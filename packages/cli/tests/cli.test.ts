import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  CompiledChronicleSchema,
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  EventDiffReportSchema,
  PUBLISHED_MANIFEST_SCHEMA_VERSION,
  SITE_INDEX_SCHEMA_VERSION,
  sortEventSummaries,
  type CompiledEventSummary,
  type EvaluationState,
  type EventData,
  type TopKeystoneSummary,
} from '@factwiki/schema';
import {
  computeEventContentSha256,
  computeEventHotness,
  loadPublishedManifest,
  runBuild,
  runDiff,
  runValidate,
  validatePublishedManifest,
  verifyCompiledDataAgainstManifest,
} from '../src/index.js';

const CLI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_ENTRY = path.join(CLI_DIR, 'src', 'cli.ts');
const FICTIONAL_FIXTURE_DIR = path.resolve(
  CLI_DIR,
  '../../tests/fixtures/fictional-events/fictional-chronicle-1042',
);

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

/**
 * Copy the isolated fictional test fixture into a temporary directory, with
 * optional controlled mutations for CLI unit/integration testing.
 */
function writeFictionalFixtureEvent(
  eventsRoot: string,
  eventId = 'fictional-chronicle-1042',
  overrides?: {
    ev1Status?: 'verified' | 'probable' | 'contested' | 'weakened' | 'refuted';
    extraClaimStatusField?: boolean;
    addCycle?: boolean;
  },
): string {
  const eventDir = path.join(eventsRoot, eventId);
  fs.mkdirSync(eventDir, { recursive: true });

  for (const fileName of fs.readdirSync(FICTIONAL_FIXTURE_DIR)) {
    fs.copyFileSync(
      path.join(FICTIONAL_FIXTURE_DIR, fileName),
      path.join(eventDir, fileName),
    );
  }

  if (eventId !== 'fictional-chronicle-1042') {
    const eventYaml = parseYaml(
      fs.readFileSync(path.join(eventDir, 'event.yaml'), 'utf8'),
    ) as Record<string, unknown>;
    eventYaml['id'] = eventId;
    fs.writeFileSync(
      path.join(eventDir, 'event.yaml'),
      stringifyYaml(eventYaml),
      'utf8',
    );
  }

  if (overrides?.ev1Status) {
    const evYaml = parseYaml(
      fs.readFileSync(path.join(eventDir, 'evidence.yaml'), 'utf8'),
    ) as { evidence: Array<Record<string, unknown>> };
    const target = evYaml.evidence.find(
      (e) => e['id'] === 'ev-fictional-foundry-seal',
    );
    if (target) {
      target['status'] = overrides.ev1Status;
    }
    fs.writeFileSync(
      path.join(eventDir, 'evidence.yaml'),
      stringifyYaml(evYaml),
      'utf8',
    );
  }

  if (overrides?.extraClaimStatusField) {
    const claimsYaml = parseYaml(
      fs.readFileSync(path.join(eventDir, 'claims.yaml'), 'utf8'),
    ) as { claims: Array<Record<string, unknown>> };
    const concl = claimsYaml.claims.find(
      (c) => c['id'] === 'cl-fictional-bell-1042',
    );
    if (concl) {
      concl['status'] = 'established';
    }
    fs.writeFileSync(
      path.join(eventDir, 'claims.yaml'),
      stringifyYaml(claimsYaml),
      'utf8',
    );
  }

  if (overrides?.addCycle) {
    const argsYaml = parseYaml(
      fs.readFileSync(path.join(eventDir, 'arguments.yaml'), 'utf8'),
    ) as { arguments: Array<Record<string, unknown>> };
    argsYaml.arguments.push({
      id: 'arg-cycle',
      fromId: 'sc-fictional-casting-date',
      toId: 'sc-fictional-casting-date',
      relation: 'supports',
      weight: 0.5,
      warrant: '非法自环用于测试。',
    });
    fs.writeFileSync(
      path.join(eventDir, 'arguments.yaml'),
      stringifyYaml(argsYaml),
      'utf8',
    );
  }

  return eventDir;
}

describe('@factwiki/cli — validate, build, diff (isolated fictional fixtures)', () => {
  it('validates clean fictional YAML bundles and enforces schema + strict refutation impact', () => {
    const tmp = makeTempDir('factwiki-val-');
    const dataDir = path.join(tmp, 'events');
    writeFictionalFixtureEvent(dataDir, 'fictional-chronicle-1042');

    const res = runValidate({ dataDir });
    expect(res.valid).toBe(true);
    expect(res.loaded).toHaveLength(1);
    expect(res.totalCheckedEvidence).toBe(4);
    expect(res.totalVerifiedRefutationPairs).toBe(6);
  });

  it('validates and builds cleanly on a 0-event empty directory while pruning stale JSON files', () => {
    const tmp = makeTempDir('factwiki-empty-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(path.join(outDir, 'events'), { recursive: true });
    const staleFile = path.join(outDir, 'events', 'retired-item.json');
    fs.writeFileSync(staleFile, '{}', 'utf8');

    const val = runValidate({ dataDir });
    expect(val.valid).toBe(true);
    expect(val.loaded).toHaveLength(0);

    const strictVal = runValidate({ dataDir, allowEmpty: false });
    expect(strictVal.valid).toBe(false);

    const built = runBuild({
      dataDir,
      outDir,
      generatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(built.success).toBe(true);
    expect(fs.existsSync(staleFile)).toBe(false);

    const parsedIndex = CompiledSiteIndexSchema.parse(
      JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8')),
    );
    expect(parsedIndex.events).toEqual([]);
    expect(parsedIndex.stats.totalEvents).toBe(0);
    expect(parsedIndex.stats.totalEvidence).toBe(0);
    expect(parsedIndex.stats.totalConclusions).toBe(0);
  });

  it('rejects hardcoded claim status in YAML and directory ID mismatches', () => {
    const tmp = makeTempDir('factwiki-bad-');
    const dataDir = path.join(tmp, 'events');
    writeFictionalFixtureEvent(dataDir, 'fictional-chronicle-1042', {
      extraClaimStatusField: true,
    });

    const res = runValidate({ dataDir });
    expect(res.valid).toBe(false);
    expect(res.loadFailures).toHaveLength(1);
    expect(res.loadFailures[0]?.errors.join('\n')).toContain('claims.yaml');

    // Directory name mismatch
    const tmp2 = makeTempDir('factwiki-mismatch-');
    const dataDir2 = path.join(tmp2, 'events');
    const createdDir = writeFictionalFixtureEvent(
      dataDir2,
      'fictional-actual-1042',
    );
    fs.renameSync(createdDir, path.join(dataDir2, 'wrong-folder-name'));

    const res2 = runValidate({ dataDir: dataDir2 });
    expect(res2.valid).toBe(false);
    expect(
      res2.results[0]?.errors.some((e) => e.code === 'EVENT_ID_MISMATCH'),
    ).toBe(true);
  });

  it('compiles validated fictional events into schema-compliant static JSON and prunes stale files', () => {
    const tmp = makeTempDir('factwiki-build-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'public-data');
    writeFictionalFixtureEvent(dataDir, 'fictional-chronicle-1042');

    // Seed a stale JSON file to verify pruning
    fs.mkdirSync(path.join(outDir, 'events'), { recursive: true });
    const staleFile = path.join(outDir, 'events', 'deleted-event.json');
    fs.writeFileSync(staleFile, '{}', 'utf8');

    const res = runBuild({
      dataDir,
      outDir,
      generatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(res.success).toBe(true);
    expect(fs.existsSync(staleFile)).toBe(false);

    const indexJson = JSON.parse(
      fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'),
    );
    const parsedIndex = CompiledSiteIndexSchema.parse(indexJson);
    expect(parsedIndex.stats.totalEvents).toBe(1);
    expect(parsedIndex.events[0]?.topKeystone?.evidenceId).toBe(
      'ev-fictional-foundry-seal',
    );
    expect(parsedIndex.events[0]?.topKeystone?.collapsedConclusions).toBe(1);

    const eventJson = JSON.parse(
      fs.readFileSync(
        path.join(outDir, 'events', 'fictional-chronicle-1042.json'),
        'utf8',
      ),
    );
    const parsedEvent = CompiledEventSchema.parse(eventJson);
    expect(parsedEvent.fragility.mostLethalEvidenceId).toBe(
      'ev-fictional-foundry-seal',
    );
    expect(
      parsedEvent.fragility.byEvidence['ev-fictional-foundry-seal']?.isKeystone,
    ).toBe(true);
    expect(
      parsedEvent.fragility.byEvidence['ev-fictional-copyist-note']?.isKeystone,
    ).toBe(false);
    expect(parsedEvent.layers.conclusionIds).toEqual([
      'cl-fictional-bell-1042',
    ]);
  });

  it('aborts build and returns non-zero exit code from CLI on invalid/cyclic events', () => {
    const tmp = makeTempDir('factwiki-invalid-cli-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    writeFictionalFixtureEvent(dataDir, 'fictional-chronicle-1042', {
      addCycle: true,
    });

    const buildRes = runBuild({ dataDir, outDir });
    expect(buildRes.success).toBe(false);
    expect(fs.existsSync(path.join(outDir, 'index.json'))).toBe(false);

    const tsxBin = path.join(CLI_DIR, 'node_modules', '.bin', 'tsx');
    let exitCode = 0;
    try {
      execFileSync(tsxBin, [CLI_ENTRY, 'validate', '--data-dir', dataDir], {
        cwd: tmp,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err) {
      exitCode = (err as { status?: number }).status ?? 1;
    }
    expect(exitCode).toBe(1);
  });

  it('computes Epistemic Blast-Radius Markdown diff across two directories and against empty base', () => {
    const tmp = makeTempDir('factwiki-diff-');
    const baseDir = path.join(tmp, 'base');
    const headDir = path.join(tmp, 'head');
    const emptyDir = path.join(tmp, 'empty');
    fs.mkdirSync(emptyDir, { recursive: true });

    writeFictionalFixtureEvent(baseDir, 'fictional-chronicle-1042', {
      ev1Status: 'verified',
    });
    writeFictionalFixtureEvent(headDir, 'fictional-chronicle-1042', {
      ev1Status: 'refuted',
    });

    const outFile = path.join(tmp, 'diff-report.md');
    const res = runDiff({
      base: baseDir,
      head: headDir,
      repoRoot: tmp,
      outputFile: outFile,
    });

    expect(res.reports).toHaveLength(1);
    expect(res.reports[0]?.conclusionChanges[0]?.statusChange).toBe('collapsed');
    expect(res.markdown).toContain('`ev-fictional-foundry-seal`');
    expect(res.markdown).toContain('`cl-fictional-bell-1042`');
    expect(res.markdown).toContain('💥 崩塌');
    expect(fs.readFileSync(outFile, 'utf8')).toBe(res.markdown);

    // Empty base directory (CI first-PR scenario)
    const firstPrDiff = runDiff({
      base: emptyDir,
      head: baseDir,
      repoRoot: tmp,
    });
    expect(firstPrDiff.reports[0]?.changeType).toBe('added');
    expect(firstPrDiff.markdown).toContain('🆕 新增事件');
  });

  it('computes diff directly from git refs (HEAD~1 vs HEAD) and executes CLI binary cleanly', () => {
    const repo = makeTempDir('factwiki-git-');
    const git = (args: string[]) =>
      execFileSync('git', args, {
        cwd: repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'FactWiki Test',
          GIT_AUTHOR_EMAIL: 'test@factwiki.local',
          GIT_COMMITTER_NAME: 'FactWiki Test',
          GIT_COMMITTER_EMAIL: 'test@factwiki.local',
        },
      });

    git(['init', '-b', 'main']);
    const eventsDir = path.join(repo, 'data', 'events');
    writeFictionalFixtureEvent(eventsDir, 'fictional-chronicle-1042', {
      ev1Status: 'verified',
    });
    git(['add', '.']);
    git(['commit', '-m', 'base fictional event']);

    writeFictionalFixtureEvent(eventsDir, 'fictional-chronicle-1042', {
      ev1Status: 'refuted',
    });
    git(['add', '.']);
    git(['commit', '-m', 'refute fictional foundry seal']);

    const diffFromGit = runDiff({
      base: 'HEAD~1',
      head: 'HEAD',
      repoRoot: repo,
    });
    expect(diffFromGit.reports).toHaveLength(1);
    expect(diffFromGit.reports[0]?.conclusionChanges[0]?.statusChange).toBe(
      'collapsed',
    );
    expect(diffFromGit.markdown).toContain('💥 崩塌');

    // Also run the real CLI entrypoint via tsx
    const tsxBin = path.join(CLI_DIR, 'node_modules', '.bin', 'tsx');
    const cliStdout = execFileSync(
      tsxBin,
      [CLI_ENTRY, 'diff', 'HEAD~1', 'HEAD'],
      { cwd: repo, encoding: 'utf8' },
    );
    expect(cliStdout).toContain('`ev-fictional-foundry-seal`');
    expect(cliStdout).toContain('`cl-fictional-bell-1042`');

    // Verify `factwiki diff --json` outputs clean parseable JSON both positionally and via --base/--head
    const jsonStdout = execFileSync(
      tsxBin,
      [CLI_ENTRY, 'diff', 'HEAD~1', 'HEAD', '--json'],
      { cwd: repo, encoding: 'utf8' },
    );
    const parsedReports = (JSON.parse(jsonStdout) as unknown[]).map((r) =>
      EventDiffReportSchema.parse(r),
    );
    expect(parsedReports).toHaveLength(1);
    expect(parsedReports[0]?.conclusionChanges[0]?.statusChange).toBe(
      'collapsed',
    );

    const namedFlagJson = execFileSync(
      tsxBin,
      [CLI_ENTRY, 'diff', '--base', 'HEAD~1', '--head', 'HEAD', '--json'],
      { cwd: repo, encoding: 'utf8' },
    );
    expect(JSON.parse(namedFlagJson)).toEqual(parsedReports);
  });

  it('supports optional --manifest validation in CLI and exports filesystem manifest/hash helpers', () => {
    const tmp = makeTempDir('factwiki-manifest-cli-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    const eventDir = writeFictionalFixtureEvent(dataDir, 'synthetic-demo-1921');

    // Also update category to one of the 6 newly added categories
    const meta = parseYaml(
      fs.readFileSync(path.join(eventDir, 'event.yaml'), 'utf8'),
    ) as Record<string, unknown>;
    meta['category'] = 'legal_constitutional';
    fs.writeFileSync(
      path.join(eventDir, 'event.yaml'),
      stringifyYaml(meta),
      'utf8',
    );

    const sha256 = computeEventContentSha256(eventDir);
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);

    // Without --manifest, validate works cleanly on private staging directories
    const stagingVal = runValidate({ dataDir });
    expect(stagingVal.valid).toBe(true);
    expect(stagingVal.manifestValidation).toBeNull();

    // Write valid manifest and verify load + validate + CLI invocation
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          schemaVersion: PUBLISHED_MANIFEST_SCHEMA_VERSION,
          events: [
            {
              eventId: 'synthetic-demo-1921',
              batchId: 'batch-test-01',
              approvedAt: '2026-01-01T00:00:00.000Z',
              contentSha256: sha256,
              revision: 1,
            },
          ],
        },
        null,
        2,
      ),
      'utf8',
    );

    const loadedManifest = loadPublishedManifest(manifestPath);
    expect(loadedManifest.events).toHaveLength(1);

    const manifestCheck = validatePublishedManifest({ dataDir, manifestPath });
    expect(manifestCheck.valid).toBe(true);
    expect(manifestCheck.computedHashes['synthetic-demo-1921']).toBe(sha256);

    const tsxBin = path.join(CLI_DIR, 'node_modules', '.bin', 'tsx');
    const valStdout = execFileSync(
      tsxBin,
      [
        CLI_ENTRY,
        'validate',
        '--data-dir',
        dataDir,
        '--manifest',
        manifestPath,
      ],
      { cwd: tmp, encoding: 'utf8' },
    );
    expect(valStdout).toContain('Validation PASSED');

    const buildRes = runBuild({ dataDir, outDir, manifestPath });
    expect(buildRes.success).toBe(true);
    const compiledCheck = verifyCompiledDataAgainstManifest({
      dataOutDir: outDir,
      manifestPath,
    });
    expect(compiledCheck.valid).toBe(true);

    // Tamper with a single YAML file -> CLI --manifest must exit non-zero
    fs.appendFileSync(path.join(eventDir, 'timeline.yaml'), '\n# tamper\n');
    let failedExit = 0;
    try {
      execFileSync(
        tsxBin,
        [
          CLI_ENTRY,
          'validate',
          '--data-dir',
          dataDir,
          '--manifest',
          manifestPath,
        ],
        { cwd: tmp, encoding: 'utf8', stdio: 'pipe' },
      );
    } catch (err) {
      failedExit = (err as { status?: number }).status ?? 1;
    }
    expect(failedExit).toBe(1);
  });

  it('reproduces the exact SDD §2.2 worked hotness table, ranking, and hotReasons from pure in-memory inputs', () => {
    interface SyntheticHotnessSpec {
      id: string;
      startYear: number;
      endYear: number;
      approvedAt: string;
      sourcesCount: number;
      evidenceCount: number;
      contestedEvidenceCount: number;
      claimsCount: number;
      contestedClaimsCount: number;
      conclusionCount: number;
      argumentsCount: number;
      contradictsCount: number;
      perspectivesCount: number;
      topKeystone: TopKeystoneSummary;
    }

    const buildSyntheticSummary = (
      spec: SyntheticHotnessSpec,
      generatedAt: string,
    ): CompiledEventSummary => {
      const sources: EventData['sources'] = Array.from(
        { length: spec.sourcesCount },
        (_, i) => ({
          id: `src-${i + 1}`,
          title: `Synthetic Source ${i + 1}`,
          author: 'Author',
          year: String(spec.startYear),
          tier: 'primary',
          archiveOrCitation: 'Archive',
          reliability: 0.9,
          biasNote: 'None',
        }),
      );

      const evidence: EventData['evidence'] = Array.from(
        { length: spec.evidenceCount },
        (_, i) => ({
          id: `ev-${i + 1}`,
          title: `Synthetic Evidence ${i + 1}`,
          summary: 'Evidence summary.',
          detail: 'Evidence detail text.',
          sourceIds: ['src-1'],
          status: i < spec.contestedEvidenceCount ? 'contested' : 'verified',
          baseConfidence: 85,
          category: 'documentary',
          falsificationCriteria: 'Falsification criteria.',
          tags: [],
        }),
      );

      const claims: EventData['claims'] = Array.from(
        { length: spec.claimsCount },
        (_, i) => ({
          id: `cl-${i + 1}`,
          title: `Synthetic Claim ${i + 1}`,
          statement: 'Claim statement.',
          detail: 'Claim detail text.',
          layer: i < spec.conclusionCount ? 'conclusion' : 'sub_claim',
          priorNote: 'Prior note.',
          tags: [],
        }),
      );

      const args: EventData['arguments'] = Array.from(
        { length: spec.argumentsCount },
        (_, i) => ({
          id: `arg-${i + 1}`,
          fromId: 'ev-1',
          toId: 'cl-1',
          relation: i < spec.contradictsCount ? 'contradicts' : 'supports',
          weight: 0.7,
          warrant: 'Warrant.',
        }),
      );

      const perspectives: EventData['perspectives'] = Array.from(
        { length: spec.perspectivesCount },
        (_, i) => ({
          id: `persp-${i + 1}`,
          school: `School ${i + 1}`,
          summary: 'School summary.',
          proponents: ['Scholar'],
          reliesOnEvidenceIds: ['ev-1'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-1'],
        }),
      );

      const eventData: EventData = {
        event: {
          id: spec.id,
          title: `Synthetic ${spec.id}`,
          subtitle: 'Subtitle',
          dateDisplay: `${spec.startYear}年`,
          startYear: spec.startYear,
          endYear: spec.endYear,
          era: 'modern',
          region: '测试区',
          category: 'social_history',
          summary: 'Synthetic summary text for hotness table verification.',
          coreQuestion: 'Core question?',
          tags: ['synthetic'],
          lastUpdated: '2027-01-02',
        },
        sources,
        evidence,
        claims,
        arguments: args,
        timeline: [],
        perspectives,
      };

      const baselineEvidence: EvaluationState['evidence'] = {};
      for (const ev of evidence) {
        baselineEvidence[ev.id] = {
          id: ev.id,
          originalStatus: ev.status,
          effectiveStatus: ev.status,
          originalBaseConfidence: ev.baseConfidence,
          effectiveBaseConfidence: ev.baseConfidence,
          effectiveStrength: 0.8,
          effectiveConfidence: 80,
          isOverridden: false,
          isBroken: false,
        };
      }

      const baselineClaims: EvaluationState['claims'] = {};
      for (let i = 0; i < claims.length; i += 1) {
        const cl = claims[i]!;
        const status =
          i < spec.contestedClaimsCount ? 'contested' : 'established';
        baselineClaims[cl.id] = {
          id: cl.id,
          layer: cl.layer,
          status,
          effectiveStrength: status === 'contested' ? 0.5 : 0.85,
          effectiveConfidence: status === 'contested' ? 50 : 85,
          positiveMass: 1,
          maxPositiveMass: 1,
          positiveScore: 0.8,
          requiresGate: 1,
          defeaterMass: 0,
          defeaterFactor: 1,
          qualifierFactor: 1,
          brokenRequirementIds: [],
          brokenPremiseIds: [],
          incomingContributions: [],
        };
      }

      const baseline: EvaluationState = {
        eventId: spec.id,
        overrides: {},
        evidence: baselineEvidence,
        claims: baselineClaims,
        perspectives: {},
        summary: {
          totalEvidence: evidence.length,
          refutedEvidenceCount: 0,
          overriddenEvidenceCount: 0,
          totalClaims: claims.length,
          totalConclusions: spec.conclusionCount,
          conclusionStatusCounts: {
            established: 0,
            probable: spec.conclusionCount,
            contested: 0,
            weakened: 0,
            collapsed: 0,
          },
          avgConclusionConfidence: 70,
        },
      };

      const hotness = computeEventHotness({
        eventData,
        baseline,
        topKeystone: spec.topKeystone,
        conclusionCount: spec.conclusionCount,
        generatedAt,
        publishedAt: spec.approvedAt,
        isPreviewDraft: false,
        featured: false,
      });

      return {
        id: spec.id,
        title: eventData.event.title,
        subtitle: eventData.event.subtitle,
        dateDisplay: eventData.event.dateDisplay,
        startYear: spec.startYear,
        endYear: spec.endYear,
        era: eventData.event.era,
        region: eventData.event.region,
        category: eventData.event.category,
        summary: eventData.event.summary,
        coreQuestion: eventData.event.coreQuestion,
        tags: eventData.event.tags,
        lastUpdated: eventData.event.lastUpdated,
        publishedAt: spec.approvedAt,
        revision: 1,
        isPreviewDraft: false,
        featured: false,
        hotnessScore: hotness.hotnessScore,
        hotnessBreakdown: hotness.hotnessBreakdown,
        hotReasonKind: hotness.hotReasonKind,
        hotReason: hotness.hotReason,
        figures: [],
        coreYears: [spec.startYear],
        counts: {
          sources: spec.sourcesCount,
          evidence: spec.evidenceCount,
          subClaims: spec.claimsCount - spec.conclusionCount,
          conclusions: spec.conclusionCount,
          arguments: spec.argumentsCount,
          keystones: 1,
          perspectives: spec.perspectivesCount,
          timeline: 0,
          contradicts: spec.contradictsCount,
        },
        statusBreakdown: baseline.summary.conclusionStatusCounts,
        avgConclusionConfidence: 70,
        conclusionHighlights: [],
        topKeystone: spec.topKeystone,
      };
    };

    const fixedTime = '2027-01-02T04:00:00.000Z';
    const specs: SyntheticHotnessSpec[] = [
      // Unsorted intentionally to verify sortEventSummaries(..., 'hot') ranking
      {
        id: 'sdd-case-birth-1893',
        startYear: 1893,
        endYear: 1901,
        approvedAt: '2027-01-02T03:40:33.949Z',
        sourcesCount: 17,
        evidenceCount: 19,
        contestedEvidenceCount: 5,
        claimsCount: 12,
        contestedClaimsCount: 7,
        conclusionCount: 5,
        argumentsCount: 36,
        contradictsCount: 7,
        perspectivesCount: 3,
        topKeystone: {
          evidenceId: 'ev-k-birth',
          title: 'Keystone Birth',
          affectedConclusions: 1,
          collapsedConclusions: 1,
          maxConfidenceDrop: 56.28,
        },
      },
      {
        id: 'sdd-case-conflict-1906-1909',
        startYear: 1906,
        endYear: 1909,
        approvedAt: '2027-01-02T03:40:33.949Z',
        sourcesCount: 20,
        evidenceCount: 16,
        contestedEvidenceCount: 2,
        claimsCount: 10,
        contestedClaimsCount: 6,
        conclusionCount: 4,
        argumentsCount: 33,
        contradictsCount: 2,
        perspectivesCount: 4,
        topKeystone: {
          evidenceId: 'ev-k-conflict',
          title: 'Keystone Conflict',
          affectedConclusions: 2,
          collapsedConclusions: 1,
          maxConfidenceDrop: 49.47,
        },
      },
      {
        id: 'sdd-case-famine-1906-1910',
        startYear: 1906,
        endYear: 1910,
        approvedAt: '2027-01-02T03:54:45.348Z',
        sourcesCount: 28,
        evidenceCount: 20,
        contestedEvidenceCount: 3,
        claimsCount: 13,
        contestedClaimsCount: 6,
        conclusionCount: 5,
        argumentsCount: 35,
        contradictsCount: 5,
        perspectivesCount: 5,
        topKeystone: {
          evidenceId: 'ev-k-famine',
          title: 'Keystone Famine',
          affectedConclusions: 2,
          collapsedConclusions: 1,
          maxConfidenceDrop: 71.23,
        },
      },
      {
        id: 'sdd-case-sishu-1902-1906',
        startYear: 1902,
        endYear: 1906,
        approvedAt: '2027-01-02T03:40:33.949Z',
        sourcesCount: 21,
        evidenceCount: 18,
        contestedEvidenceCount: 5,
        claimsCount: 9,
        contestedClaimsCount: 4,
        conclusionCount: 4,
        argumentsCount: 30,
        contradictsCount: 8,
        perspectivesCount: 4,
        topKeystone: {
          evidenceId: 'ev-k-sishu',
          title: 'Keystone Sishu',
          affectedConclusions: 1,
          collapsedConclusions: 1,
          maxConfidenceDrop: 49.92,
        },
      },
    ];

    const summaries = specs.map((s) => buildSyntheticSummary(s, fixedTime));
    const hotRanked = sortEventSummaries(summaries, 'hot');

    expect(hotRanked.map((e) => e.id)).toEqual([
      'sdd-case-famine-1906-1910',
      'sdd-case-sishu-1902-1906',
      'sdd-case-birth-1893',
      'sdd-case-conflict-1906-1909',
    ]);

    // Verify exact SDD §2.2 worked table scores, breakdowns, and hotReasons
    const [r1, r2, r3, r4] = hotRanked;
    expect(r1!.hotnessScore).toBe(67.71);
    expect(r1!.hotnessBreakdown).toEqual({
      controversy: 49.43,
      drama: 64.42,
      depth: 80.43,
      freshness: 99.99,
    });
    expect(r1!.hotReasonKind).toBe('drama');
    expect(r1!.hotReason).toBe('致命基石 · 推翻 -71.2%');

    expect(r2!.hotnessScore).toBe(63.49);
    expect(r2!.hotnessBreakdown).toEqual({
      controversy: 55.28,
      drama: 47.44,
      depth: 74.55,
      freshness: 99.97,
    });
    expect(r2!.hotReasonKind).toBe('controversy');
    expect(r2!.hotReason).toBe('高争议 · 4 学派对垒');

    expect(r3!.hotnessScore).toBe(62.72);
    expect(r3!.hotnessBreakdown).toEqual({
      controversy: 49.96,
      drama: 50.21,
      depth: 75.89,
      freshness: 99.97,
    });
    expect(r3!.hotReasonKind).toBe('controversy');
    expect(r3!.hotReason).toBe('高争议 · 7 项存疑命题');

    expect(r4!.hotnessScore).toBe(60.27);
    expect(r4!.hotnessBreakdown).toEqual({
      controversy: 43.17,
      drama: 50.85,
      depth: 74.55,
      freshness: 99.97,
    });
    expect(r4!.hotReasonKind).toBe('drama');
    expect(r4!.hotReason).toBe('致命基石 · 推翻 -49.5%');

    // Verify 30-day freshness half-life decay on fixed generatedAt
    const thirtyDaysLater = buildSyntheticSummary(
      specs[2]!,
      '2027-02-01T03:54:45.348Z',
    );
    expect(thirtyDaysLater.hotnessBreakdown.freshness).toBe(50);
  });

  it('compiles multi-event synthetic /tmp fixtures deterministically with fixed manifest approvedAt and generatedAt', () => {
    const tmp = makeTempDir('factwiki-synthetic-build-determinism-');
    const dataDir = path.join(tmp, 'events');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    const outDir1 = path.join(tmp, 'out1');
    const outDir2 = path.join(tmp, 'out2');

    const evEarlyDir = writeFictionalFixtureEvent(dataDir, 'synth-early-1893');
    const evLateDir = writeFictionalFixtureEvent(dataDir, 'synth-late-1906');

    const patchYaml = (
      filePath: string,
      mutate: (doc: Record<string, unknown>) => void,
    ): void => {
      const parsed = parseYaml(
        fs.readFileSync(filePath, 'utf8'),
      ) as Record<string, unknown>;
      mutate(parsed);
      fs.writeFileSync(filePath, stringifyYaml(parsed), 'utf8');
    };

    patchYaml(path.join(evEarlyDir, 'event.yaml'), (ev) => {
      ev['startYear'] = 1893;
      ev['endYear'] = 1901;
      ev['dateDisplay'] = '1893–1901 年';
    });
    patchYaml(path.join(evEarlyDir, 'timeline.yaml'), (doc) => {
      doc['timeline'] = [
        {
          id: 'tl-early-ctx',
          dateDisplay: '1878 年',
          sortKey: '1878-01-01-01',
          title: '先期背景节点',
          summary: '用于验证区间外自动推断为 context。',
          phase: '家世背景',
          evidenceIds: ['ev-fictional-foundry-seal'],
          claimIds: ['cl-fictional-bell-1042'],
        },
        {
          id: 'tl-early-core',
          dateDisplay: '1893 年',
          sortKey: '1893-12-26-01',
          title: '区间内核心节点',
          summary: '用于验证区间内自动推断为 core。',
          phase: '核心阶段',
          evidenceIds: ['ev-fictional-foundry-seal'],
          claimIds: ['cl-fictional-bell-1042'],
        },
      ];
    });

    patchYaml(path.join(evLateDir, 'event.yaml'), (ev) => {
      ev['startYear'] = 1906;
      ev['endYear'] = 1910;
      ev['dateDisplay'] = '1906–1910 年';
    });
    patchYaml(path.join(evLateDir, 'timeline.yaml'), (doc) => {
      doc['timeline'] = [
        {
          id: 'tl-late-core',
          dateDisplay: '1906 年',
          sortKey: '1906-12-04-01',
          title: '后期核心节点',
          summary: '用于验证跨事件编年合并与年份范围统计。',
          phase: '核心演进',
          evidenceIds: ['ev-fictional-foundry-seal'],
          claimIds: ['cl-fictional-bell-1042'],
        },
        {
          id: 'tl-late-hist',
          dateDisplay: '1936 年',
          sortKey: '1936-09-01-01',
          title: '后世史料节点',
          summary: '用于验证史料阶段自动推断为 historiography。',
          phase: '史料生成',
          evidenceIds: ['ev-fictional-copyist-note'],
          claimIds: ['cl-fictional-bell-1042'],
        },
      ];
    });

    const shaEarly = computeEventContentSha256(evEarlyDir);
    const shaLate = computeEventContentSha256(evLateDir);
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          schemaVersion: PUBLISHED_MANIFEST_SCHEMA_VERSION,
          events: [
            {
              eventId: 'synth-early-1893',
              batchId: 'batch-synth-01',
              approvedAt: '2027-01-02T03:40:33.949Z',
              contentSha256: shaEarly,
              revision: 1,
            },
            {
              eventId: 'synth-late-1906',
              batchId: 'batch-synth-01',
              approvedAt: '2027-01-02T03:54:45.348Z',
              contentSha256: shaLate,
              revision: 2,
            },
          ],
        },
        null,
        2,
      ),
      'utf8',
    );

    const fixedTime = '2027-01-02T04:00:00.000Z';
    const b1 = runBuild({
      dataDir,
      outDir: outDir1,
      manifestPath,
      generatedAt: fixedTime,
    });
    const b2 = runBuild({
      dataDir,
      outDir: outDir2,
      manifestPath,
      generatedAt: fixedTime,
    });

    expect(b1.success).toBe(true);
    expect(b2.success).toBe(true);

    // Byte-for-byte determinism with fixed generatedAt & fixed manifest approvedAt
    expect(fs.readFileSync(path.join(outDir1, 'index.json'), 'utf8')).toBe(
      fs.readFileSync(path.join(outDir2, 'index.json'), 'utf8'),
    );
    expect(fs.readFileSync(path.join(outDir1, 'chronicle.json'), 'utf8')).toBe(
      fs.readFileSync(path.join(outDir2, 'chronicle.json'), 'utf8'),
    );

    expect(b1.index!.schemaVersion).toBe(SITE_INDEX_SCHEMA_VERSION);
    expect(b1.index!.events).toHaveLength(2);
    expect(b1.index!.yearRange).toEqual({ minYear: 1893, maxYear: 1910 });

    // Chronicle compiles all 4 synthetic timeline entries in chronological order with expected scopes
    expect(b1.chronicle!.entries).toHaveLength(4);
    expect(
      b1.chronicle!.entries.map((e) => ({ id: e.entryId, scope: e.scope })),
    ).toEqual([
      { id: 'tl-early-ctx', scope: 'context' },
      { id: 'tl-early-core', scope: 'core' },
      { id: 'tl-late-core', scope: 'core' },
      { id: 'tl-late-hist', scope: 'historiography' },
    ]);

    const earlySummary = b1.index!.events.find(
      (e) => e.id === 'synth-early-1893',
    )!;
    const lateSummary = b1.index!.events.find(
      (e) => e.id === 'synth-late-1906',
    )!;
    expect(earlySummary.hotnessBreakdown.freshness).toBe(99.97);
    expect(lateSummary.hotnessBreakdown.freshness).toBe(99.99);
    expect(lateSummary.revision).toBe(2);

    const verified = verifyCompiledDataAgainstManifest({
      dataOutDir: outDir1,
      manifestPath,
    });
    expect(verified.valid).toBe(true);
    expect(verified.errors).toEqual([]);
  });

  it('validates figures.yaml, curation.yaml, cross-event conflicts, unregistered synthesis, orphan omission, and --preview-manifest', () => {
    const tmp = makeTempDir('factwiki-corpus-meta-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    const figuresPath = path.join(tmp, 'figures.yaml');
    const curationPath = path.join(tmp, 'curation.yaml');
    const previewManifestPath = path.join(tmp, 'preview-manifest.json');

    const ev1Dir = writeFictionalFixtureEvent(dataDir, 'synthetic-alpha-1906');
    const ev2Dir = writeFictionalFixtureEvent(dataDir, 'synthetic-beta-1906');

    const patchEventYaml = (
      dir: string,
      patch: Record<string, unknown>,
    ): void => {
      const y = parseYaml(
        fs.readFileSync(path.join(dir, 'event.yaml'), 'utf8'),
      ) as Record<string, unknown>;
      Object.assign(y, patch);
      fs.writeFileSync(path.join(dir, 'event.yaml'), stringifyYaml(y), 'utf8');
    };

    patchEventYaml(ev1Dir, {
      startYear: 1906,
      endYear: 1908,
      figures: [
        { id: 'fig-lead', name: '传主甲', role: 'protagonist', roleLabel: '主角' },
        { id: 'fig-unreg', name: '未登记人物', role: 'key_participant' },
      ],
    });
    patchEventYaml(ev2Dir, {
      startYear: 1906,
      endYear: 1906,
      figures: [{ id: 'fig-lead', name: '传主甲', role: 'protagonist' }],
    });

    // Write valid figures.yaml with 1 registered active figure + 1 orphan figure
    fs.writeFileSync(
      figuresPath,
      stringifyYaml({
        schemaVersion: '1.0.0',
        figures: [
          {
            id: 'fig-lead',
            name: '传主甲',
            aliases: ['字甲'],
            birthYear: 1880,
            deathYear: 1950,
            era: 'modern',
            domains: ['思想文化'],
            briefBio: '测试人物小传。',
          },
          {
            id: 'fig-orphan',
            name: '孤立人物',
            birthYear: 1870,
          },
        ],
      }),
      'utf8',
    );

    // Write valid curation.yaml pinning ev2
    fs.writeFileSync(
      curationPath,
      stringifyYaml({
        schemaVersion: '1.0.0',
        featuredEventIds: ['synthetic-beta-1906'],
        featuredFigureIds: ['fig-lead'],
      }),
      'utf8',
    );

    // Preview manifest has ONLY ev1 matching SHA; ev2 is an unpublished preview draft
    const sha1 = computeEventContentSha256(ev1Dir);
    fs.writeFileSync(
      previewManifestPath,
      JSON.stringify(
        {
          schemaVersion: PUBLISHED_MANIFEST_SCHEMA_VERSION,
          events: [
            {
              eventId: 'synthetic-alpha-1906',
              batchId: 'batch-prev',
              approvedAt: '2027-01-01T00:00:00.000Z',
              contentSha256: sha1,
              revision: 1,
            },
          ],
        },
        null,
        2,
      ),
      'utf8',
    );

    // Auto-discovery picks up sibling figures.yaml & curation.yaml
    const built = runBuild({
      dataDir,
      outDir,
      previewManifestPath,
      generatedAt: '2027-01-02T00:00:00.000Z',
    });
    expect(built.success).toBe(true);
    expect(
      built.validation.corpusMetaValidation.warnings.some(
        (w) => w.code === 'FIGURE_UNREGISTERED' && w.figureId === 'fig-unreg',
      ),
    ).toBe(true);
    expect(
      built.validation.corpusMetaValidation.warnings.some(
        (w) =>
          w.code === 'ORPHAN_FIGURE_REGISTRY_ENTRY' &&
          w.figureId === 'fig-orphan',
      ),
    ).toBe(true);

    // Orphan figure must NOT appear in index.json; unregistered figure IS synthesized
    const parsedIndex = CompiledSiteIndexSchema.parse(
      JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8')),
    );
    expect(parsedIndex.stats.totalFigures).toBe(2);
    expect(parsedIndex.figures.map((f) => f.id)).toEqual([
      'fig-lead',
      'fig-unreg',
    ]);
    expect(parsedIndex.figures[0]?.isRegistered).toBe(true);
    expect(parsedIndex.figures[0]?.featured).toBe(true);
    expect(parsedIndex.figures[1]?.isRegistered).toBe(false);

    // Check preview draft flags & featured reason
    const ev1Summary = parsedIndex.events.find(
      (e) => e.id === 'synthetic-alpha-1906',
    )!;
    const ev2Summary = parsedIndex.events.find(
      (e) => e.id === 'synthetic-beta-1906',
    )!;
    expect(ev1Summary.isPreviewDraft).toBe(false);
    expect(ev1Summary.publishedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(ev2Summary.isPreviewDraft).toBe(true);
    expect(ev2Summary.publishedAt).toBeUndefined();
    expect(ev2Summary.featured).toBe(true);
    expect(ev2Summary.hotReasonKind).toBe('featured');
    expect(ev2Summary.hotReason).toBe('编辑精选');

    // Chronicle inherits figureIds when omitted
    const parsedChronicle = CompiledChronicleSchema.parse(
      JSON.parse(fs.readFileSync(path.join(outDir, 'chronicle.json'), 'utf8')),
    );
    expect(parsedChronicle.entries.every((e) => e.figuresInherited)).toBe(true);

    // Future date clamps ageDays to 0 (freshness = 100)
    const futureBuild = runBuild({
      dataDir,
      outDir,
      previewManifestPath,
      generatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(
      futureBuild.index!.events.find((e) => e.id === 'synthetic-alpha-1906')!
        .hotnessBreakdown.freshness,
    ).toBe(100);

    // Explicit missing --figures / --curation fails
    const missingExplicit = runValidate({
      dataDir,
      figuresPath: path.join(tmp, 'nope-figures.yaml'),
      curationPath: path.join(tmp, 'nope-curation.yaml'),
    });
    expect(missingExplicit.valid).toBe(false);
    expect(
      missingExplicit.corpusMetaValidation.errors.map((e) => e.code),
    ).toEqual(
      expect.arrayContaining([
        'FIGURES_FILE_NOT_FOUND',
        'CURATION_FILE_NOT_FOUND',
      ]),
    );

    // FIGURE_NAME_CONFLICT (event vs figures.yaml & event vs event)
    patchEventYaml(ev2Dir, {
      figures: [{ id: 'fig-lead', name: '传主冲突名', role: 'protagonist' }],
    });
    const conflictVal = runValidate({ dataDir, figuresPath, curationPath });
    expect(conflictVal.valid).toBe(false);
    expect(
      conflictVal.corpusMetaValidation.errors.some(
        (e) => e.code === 'FIGURE_NAME_CONFLICT',
      ),
    ).toBe(true);

    // Fix name conflict, test TIMELINE_UNKNOWN_FIGURE_REF and TIMELINE_UNPARSEABLE_YEAR
    patchEventYaml(ev2Dir, {
      figures: [{ id: 'fig-lead', name: '传主甲', role: 'protagonist' }],
    });
    const tlYaml = parseYaml(
      fs.readFileSync(path.join(ev2Dir, 'timeline.yaml'), 'utf8'),
    ) as { timeline: Array<Record<string, unknown>> };
    tlYaml.timeline[0]!['figureIds'] = ['fig-not-in-event'];
    tlYaml.timeline[0]!['sortKey'] = 'undated-node';
    fs.writeFileSync(
      path.join(ev2Dir, 'timeline.yaml'),
      stringifyYaml(tlYaml),
      'utf8',
    );
    const tlBadVal = runValidate({ dataDir, figuresPath, curationPath });
    expect(tlBadVal.valid).toBe(false);
    expect(
      tlBadVal.corpusMetaValidation.errors.map((e) => e.code),
    ).toEqual(
      expect.arrayContaining([
        'TIMELINE_UNKNOWN_FIGURE_REF',
        'TIMELINE_UNPARSEABLE_YEAR',
      ]),
    );

    // CURATION_UNKNOWN_EVENT_REF & CURATION_UNKNOWN_FIGURE_REF (orphan figure)
    fs.writeFileSync(
      curationPath,
      stringifyYaml({
        schemaVersion: '1.0.0',
        featuredEventIds: ['missing-event-id'],
        featuredFigureIds: ['fig-orphan'],
      }),
      'utf8',
    );
    const curBadVal = runValidate({ dataDir, figuresPath, curationPath });
    expect(curBadVal.valid).toBe(false);
    expect(
      curBadVal.corpusMetaValidation.errors.map((e) => e.code),
    ).toEqual(
      expect.arrayContaining([
        'CURATION_UNKNOWN_EVENT_REF',
        'CURATION_UNKNOWN_FIGURE_REF',
      ]),
    );

    // --manifest and --preview-manifest mutually exclusive
    expect(() =>
      runBuild({
        dataDir,
        outDir,
        manifestPath: previewManifestPath,
        previewManifestPath,
      }),
    ).toThrow(/mutually exclusive|both/i);
  });
});
