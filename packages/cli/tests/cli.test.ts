import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  EventDiffReportSchema,
  PUBLISHED_MANIFEST_SCHEMA_VERSION,
} from '@factwiki/schema';
import {
  computeEventContentSha256,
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
});
