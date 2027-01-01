import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  ArgumentsFileSchema,
  ClaimNodeSchema,
  ClaimsFileSchema,
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  EVENT_YAML_FILES,
  EventCategorySchema,
  EventDataSchema,
  EventMetaSchema,
  EvidenceFileSchema,
  EvidenceItemSchema,
  PUBLISHED_MANIFEST_SCHEMA_VERSION,
  PerspectivesFileSchema,
  PublishedManifestEntrySchema,
  PublishedManifestSchema,
  SORTED_EVENT_YAML_FILES,
  SourcesFileSchema,
  TMS_CONSTANTS,
  TimelineFileSchema,
  computeEventBundleContentSha256,
  normalizeLineEndings,
  serializeCanonicalEventYamlFiles,
} from '../src/index.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FICTIONAL_FIXTURE_DIR = path.resolve(
  THIS_DIR,
  '../../../tests/fixtures/fictional-events/fictional-chronicle-1042',
);

function readFixtureYaml(fileName: string): unknown {
  return parseYaml(
    fs.readFileSync(path.join(FICTIONAL_FIXTURE_DIR, fileName), 'utf8'),
  );
}

describe('@factwiki/schema', () => {
  it('parses the isolated fictional fixture (7 YAML files) into EventData', () => {
    const event = EventMetaSchema.parse(readFixtureYaml('event.yaml'));
    const { sources } = SourcesFileSchema.parse(readFixtureYaml('sources.yaml'));
    const { evidence } = EvidenceFileSchema.parse(
      readFixtureYaml('evidence.yaml'),
    );
    const { claims } = ClaimsFileSchema.parse(readFixtureYaml('claims.yaml'));
    const { arguments: args } = ArgumentsFileSchema.parse(
      readFixtureYaml('arguments.yaml'),
    );
    const { timeline } = TimelineFileSchema.parse(
      readFixtureYaml('timeline.yaml'),
    );
    const { perspectives } = PerspectivesFileSchema.parse(
      readFixtureYaml('perspectives.yaml'),
    );

    const assembled = EventDataSchema.parse({
      event,
      sources,
      evidence,
      claims,
      arguments: args,
      timeline,
      perspectives,
    });

    expect(assembled.event.id).toBe('fictional-chronicle-1042');
    expect(assembled.evidence).toHaveLength(4);
    expect(assembled.claims).toHaveLength(2);
    expect(assembled.arguments).toHaveLength(5);
  });

  it('strictly rejects hardcoded status or confidence fields in claims.yaml', () => {
    const badClaimWithStatus = {
      id: 'cl-bad',
      title: '非法硬编码状态',
      statement: '结论不允许在 YAML 中手写状态或置信度。',
      detail: '状态必须完全由 TMS 引擎从证据图谱动态计算得出。',
      layer: 'conclusion',
      priorNote: '测试约束',
      status: 'established',
    };
    expect(() => ClaimNodeSchema.parse(badClaimWithStatus)).toThrow();

    const badClaimWithConfidence = {
      id: 'cl-bad-2',
      title: '非法硬编码置信度',
      statement: '结论不允许手写 confidence 字段。',
      detail: '状态必须完全由 TMS 引擎从证据图谱动态计算得出。',
      layer: 'sub_claim',
      priorNote: '测试约束',
      confidence: 95,
    };
    expect(() => ClaimNodeSchema.parse(badClaimWithConfidence)).toThrow();
  });

  it('rejects non-refuted evidence with baseConfidence < 1 or missing falsificationCriteria', () => {
    const zeroConfEvidence = {
      id: 'ev-zero',
      title: '零置信度未推翻论据',
      summary: '非 refuted 论据不可设置 baseConfidence 为 0。',
      detail: '如果未推翻前有效强度已为 0，推翻它不会产生任何变化。',
      sourceIds: ['src-1'],
      status: 'verified',
      baseConfidence: 0,
      category: 'documentary',
      falsificationCriteria: '找到反证即可推翻。',
    };
    expect(() => EvidenceItemSchema.parse(zeroConfEvidence)).toThrow();

    const missingFalsification = {
      ...zeroConfEvidence,
      baseConfidence: 80,
      falsificationCriteria: '',
    };
    expect(() => EvidenceItemSchema.parse(missingFalsification)).toThrow();

    // Refuted evidence is allowed to have baseConfidence = 0
    const refutedEvidence = {
      ...zeroConfEvidence,
      status: 'refuted',
      baseConfidence: 0,
    };
    expect(() => EvidenceItemSchema.parse(refutedEvidence)).not.toThrow();
  });

  it('rejects self-loops, out-of-range weights, invalid IDs, and endYear < startYear', () => {
    expect(() =>
      ArgumentsFileSchema.parse({
        arguments: [
          {
            id: 'arg-self',
            fromId: 'sc-1',
            toId: 'sc-1',
            relation: 'supports',
            weight: 0.5,
            warrant: '自环应当被拒绝',
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      ArgumentsFileSchema.parse({
        arguments: [
          {
            id: 'arg-low-weight',
            fromId: 'ev-1',
            toId: 'cl-1',
            relation: 'supports',
            weight: 0.05,
            warrant: '权重低于 0.1 应当被拒绝',
          },
        ],
      }),
    ).toThrow();

    const parsedEvent = EventMetaSchema.parse(readFixtureYaml('event.yaml'));
    expect(() =>
      EventMetaSchema.parse({
        ...parsedEvent,
        startYear: 1042,
        endYear: 1040,
      }),
    ).toThrow();

    expect(() =>
      EventMetaSchema.parse({
        ...parsedEvent,
        id: 'Invalid_Upper_ID',
      }),
    ).toThrow();
  });

  it('validates empty CompiledSiteIndexSchema (0 records) cleanly', () => {
    const emptyIndex = CompiledSiteIndexSchema.parse({
      schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
      generatedAt: '2026-01-01T00:00:00.000Z',
      repoUrl: TMS_CONSTANTS.REPO_URL,
      stats: {
        totalEvents: 0,
        totalSources: 0,
        totalEvidence: 0,
        totalSubClaims: 0,
        totalConclusions: 0,
        totalArguments: 0,
        totalKeystones: 0,
      },
      events: [],
    });

    expect(emptyIndex.events).toEqual([]);
    expect(emptyIndex.stats.totalEvents).toBe(0);
  });

  it('validates CompiledEvent and CompiledSiteIndex bundle schemas using fictional fixture data', () => {
    const event = EventMetaSchema.parse(readFixtureYaml('event.yaml'));
    const { sources } = SourcesFileSchema.parse(readFixtureYaml('sources.yaml'));
    const { evidence } = EvidenceFileSchema.parse(
      readFixtureYaml('evidence.yaml'),
    );
    const { claims } = ClaimsFileSchema.parse(readFixtureYaml('claims.yaml'));
    const { arguments: args } = ArgumentsFileSchema.parse(
      readFixtureYaml('arguments.yaml'),
    );
    const { timeline } = TimelineFileSchema.parse(
      readFixtureYaml('timeline.yaml'),
    );
    const { perspectives } = PerspectivesFileSchema.parse(
      readFixtureYaml('perspectives.yaml'),
    );

    const compiledEvent = CompiledEventSchema.parse({
      schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
      generatedAt: '2026-01-01T00:00:00.000Z',
      event,
      sources,
      evidence,
      claims,
      arguments: args,
      timeline,
      perspectives,
      baseline: {
        eventId: event.id,
        overrides: {},
        evidence: {
          'ev-fictional-foundry-seal': {
            id: 'ev-fictional-foundry-seal',
            originalStatus: 'verified',
            effectiveStatus: 'verified',
            originalBaseConfidence: 94,
            effectiveBaseConfidence: 94,
            effectiveStrength: 0.94,
            effectiveConfidence: 94,
            isOverridden: false,
            isBroken: false,
          },
        },
        claims: {
          'sc-fictional-casting-date': {
            id: 'sc-fictional-casting-date',
            layer: 'sub_claim',
            status: 'established',
            effectiveStrength: 0.85,
            effectiveConfidence: 85,
            positiveMass: 1.597,
            maxPositiveMass: 1.75,
            positiveScore: 0.86,
            requiresGate: 0.96,
            defeaterMass: 0,
            defeaterFactor: 1,
            qualifierFactor: 1,
            brokenRequirementIds: [],
            brokenPremiseIds: [],
            incomingContributions: [
              {
                argumentId: 'arg-fictional-01',
                fromId: 'ev-fictional-foundry-seal',
                toId: 'sc-fictional-casting-date',
                relation: 'requires',
                weight: 0.95,
                premiseStrength: 0.94,
                premiseBroken: false,
                effectiveImpact: 0.893,
              },
            ],
          },
          'cl-fictional-bell-1042': {
            id: 'cl-fictional-bell-1042',
            layer: 'conclusion',
            status: 'probable',
            effectiveStrength: 0.65,
            effectiveConfidence: 65,
            positiveMass: 0.782,
            maxPositiveMass: 0.92,
            positiveScore: 0.76,
            requiresGate: 0.91,
            defeaterMass: 0.326,
            defeaterFactor: 0.78,
            qualifierFactor: 0.98,
            brokenRequirementIds: [],
            brokenPremiseIds: [],
            incomingContributions: [
              {
                argumentId: 'arg-fictional-03',
                fromId: 'sc-fictional-casting-date',
                toId: 'cl-fictional-bell-1042',
                relation: 'requires',
                weight: 0.92,
                premiseStrength: 0.85,
                premiseBroken: false,
                effectiveImpact: 0.782,
              },
            ],
          },
        },
        perspectives: {
          'persp-fictional-metallurgy': {
            id: 'persp-fictional-metallurgy',
            viabilityScore: 76,
            intactReliedCount: 2,
            refutedReliedCount: 0,
            activeChallengeCount: 1,
            avgSupportedClaimConfidence: 65,
            status: 'dominant',
          },
        },
        summary: {
          totalEvidence: 4,
          refutedEvidenceCount: 0,
          overriddenEvidenceCount: 0,
          totalClaims: 2,
          totalConclusions: 1,
          conclusionStatusCounts: {
            established: 0,
            probable: 1,
            contested: 0,
            weakened: 0,
            collapsed: 0,
          },
          avgConclusionConfidence: 65,
        },
      },
      fragility: {
        eventId: event.id,
        byEvidence: {
          'ev-fictional-foundry-seal': {
            evidenceId: 'ev-fictional-foundry-seal',
            targetStatus: 'refuted',
            affectedClaimIds: [
              'sc-fictional-casting-date',
              'cl-fictional-bell-1042',
            ],
            affectedConclusionIds: ['cl-fictional-bell-1042'],
            collapsedConclusionIds: ['cl-fictional-bell-1042'],
            downgradedConclusionIds: [],
            reinstatedConclusionIds: [],
            maxConfidenceDrop: 65,
            maxConfidenceGain: 0,
            totalAbsoluteDelta: 65,
            isKeystone: true,
            impacts: [],
          },
        },
        byClaim: {
          'cl-fictional-bell-1042': {
            claimId: 'cl-fictional-bell-1042',
            layer: 'conclusion',
            vulnerableTo: [
              {
                evidenceId: 'ev-fictional-foundry-seal',
                confidenceDelta: -65,
                baselineStatus: 'probable',
                simulatedStatus: 'collapsed',
                statusChange: 'collapsed',
                causesCollapse: true,
                viaRequires: true,
                shortestPathLength: 2,
              },
            ],
          },
        },
        keystoneRanking: ['ev-fictional-foundry-seal'],
        mostLethalEvidenceId: 'ev-fictional-foundry-seal',
      },
      topologicalOrder: [
        'ev-fictional-alloy-assay',
        'ev-fictional-copyist-note',
        'ev-fictional-foundry-seal',
        'ev-fictional-rim-wear',
        'sc-fictional-casting-date',
        'cl-fictional-bell-1042',
      ],
      layers: {
        evidenceIds: [
          'ev-fictional-alloy-assay',
          'ev-fictional-copyist-note',
          'ev-fictional-foundry-seal',
          'ev-fictional-rim-wear',
        ],
        subClaimIds: ['sc-fictional-casting-date'],
        conclusionIds: ['cl-fictional-bell-1042'],
      },
    });

    expect(compiledEvent.fragility.mostLethalEvidenceId).toBe(
      'ev-fictional-foundry-seal',
    );

    const index = CompiledSiteIndexSchema.parse({
      schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
      generatedAt: '2026-01-01T00:00:00.000Z',
      repoUrl: TMS_CONSTANTS.REPO_URL,
      stats: {
        totalEvents: 1,
        totalSources: 3,
        totalEvidence: 4,
        totalSubClaims: 1,
        totalConclusions: 1,
        totalArguments: 5,
        totalKeystones: 1,
      },
      events: [
        {
          id: event.id,
          title: event.title,
          subtitle: event.subtitle,
          englishTitle: event.englishTitle,
          dateDisplay: event.dateDisplay,
          startYear: event.startYear,
          era: event.era,
          eraLabel: event.eraLabel,
          region: event.region,
          category: event.category,
          summary: event.summary,
          coreQuestion: event.coreQuestion,
          tags: event.tags,
          lastUpdated: event.lastUpdated,
          counts: {
            sources: 3,
            evidence: 4,
            subClaims: 1,
            conclusions: 1,
            arguments: 5,
            keystones: 1,
          },
          statusBreakdown: {
            established: 0,
            probable: 1,
            contested: 0,
            weakened: 0,
            collapsed: 0,
          },
          avgConclusionConfidence: 65,
          conclusionHighlights: [
            {
              id: 'cl-fictional-bell-1042',
              title: '虚构古钟铭文确属 1042 年原生铸刻而非后世重铸（核心结论）',
              status: 'probable',
              effectiveConfidence: 65,
            },
          ],
          topKeystone: {
            evidenceId: 'ev-fictional-foundry-seal',
            title: '封闭铸造窖坑出土带 1042 纪年模印的钟耳残范（虚构样本）',
            affectedConclusions: 1,
            collapsedConclusions: 1,
            maxConfidenceDrop: 65,
          },
        },
      ],
    });

    expect(index.events).toHaveLength(1);
    expect(TMS_CONSTANTS.STATUS_MULTIPLIER.refuted).toBe(0);
    expect(TMS_CONSTANTS.REQUIRES_INTACT_FLOOR).toBeGreaterThanOrEqual(
      TMS_CONSTANTS.COLLAPSE_CAP,
    );
    expect(TMS_CONSTANTS.REQUIRES_INTACT_FLOOR).toBeGreaterThanOrEqual(
      TMS_CONSTANTS.COLLAPSE_ADDITIONAL_DECAY,
    );
  });

  it('supports all 12 EventCategory enum values and rejects unknown categories', () => {
    const expectedCategories = [
      'political_coup',
      'military_campaign',
      'diplomatic_crisis',
      'archaeological_dating',
      'institutional_change',
      'social_history',
      'party_history',
      'revolutionary_movement',
      'ideological_cultural',
      'economic_policy',
      'legal_constitutional',
      'biographical_milestone',
    ] as const;

    expect(EventCategorySchema.options).toEqual(expectedCategories);
    expect(EventCategorySchema.options).toHaveLength(12);

    const baseEvent = EventMetaSchema.parse(readFixtureYaml('event.yaml'));
    for (const category of expectedCategories) {
      const parsed = EventMetaSchema.parse({ ...baseEvent, category });
      expect(parsed.category).toBe(category);
    }

    expect(() =>
      EventMetaSchema.parse({ ...baseEvent, category: 'unknown_category' }),
    ).toThrow();
  });

  it('strictly validates PublishedManifestSchema and rejects duplicates, bad hashes, or private fields', () => {
    const validSha = 'a'.repeat(64);
    const validEmpty = PublishedManifestSchema.parse({
      schemaVersion: PUBLISHED_MANIFEST_SCHEMA_VERSION,
      events: [],
    });
    expect(validEmpty.events).toEqual([]);

    const validPopulated = PublishedManifestSchema.parse({
      schemaVersion: '1.0.0',
      events: [
        {
          eventId: 'sample-event-1921',
          batchId: 'batch-2026-01',
          approvedAt: '2026-01-01T08:30:00+08:00',
          contentSha256: validSha,
          revision: 1,
        },
        {
          eventId: 'sample-event-1949',
          batchId: 'batch-2026-02',
          approvedAt: '2026-02-01T00:00:00.000Z',
          contentSha256: '0123456789abcdef'.repeat(4),
        },
      ],
    });
    expect(validPopulated.events).toHaveLength(2);

    // Reject extra private fields on entry or root
    expect(() =>
      PublishedManifestEntrySchema.parse({
        eventId: 'sample-event-1921',
        batchId: 'batch-1',
        approvedAt: '2026-01-01T00:00:00Z',
        contentSha256: validSha,
        reviewNotes: 'private reviewer comment',
      }),
    ).toThrow();

    expect(() =>
      PublishedManifestSchema.parse({
        schemaVersion: '1.0.0',
        events: [],
        privateStagingDir: '/tmp/private-drafts',
      }),
    ).toThrow();

    // Reject duplicate eventId
    expect(() =>
      PublishedManifestSchema.parse({
        schemaVersion: '1.0.0',
        events: [
          {
            eventId: 'dup-event',
            batchId: 'batch-1',
            approvedAt: '2026-01-01T00:00:00Z',
            contentSha256: validSha,
          },
          {
            eventId: 'dup-event',
            batchId: 'batch-2',
            approvedAt: '2026-01-02T00:00:00Z',
            contentSha256: 'b'.repeat(64),
          },
        ],
      }),
    ).toThrow();

    // Reject uppercase/short SHA-256, non-ISO timestamp, non-positive revision, bad slug
    expect(() =>
      PublishedManifestEntrySchema.parse({
        eventId: 'sample-event',
        batchId: 'batch-1',
        approvedAt: '2026-01-01T00:00:00Z',
        contentSha256: 'A'.repeat(64),
      }),
    ).toThrow();

    expect(() =>
      PublishedManifestEntrySchema.parse({
        eventId: 'sample-event',
        batchId: 'batch-1',
        approvedAt: '2026-01-01',
        contentSha256: validSha,
      }),
    ).toThrow();

    expect(() =>
      PublishedManifestEntrySchema.parse({
        eventId: 'sample-event',
        batchId: 'batch-1',
        approvedAt: '2026-01-01T00:00:00Z',
        contentSha256: validSha,
        revision: 0,
      }),
    ).toThrow();

    expect(() =>
      PublishedManifestEntrySchema.parse({
        eventId: 'Invalid_Slug',
        batchId: 'batch-1',
        approvedAt: '2026-01-01T00:00:00Z',
        contentSha256: validSha,
      }),
    ).toThrow();
  });

  it('computes deterministic LF-normalized SHA-256 matching node:crypto across canonical 7 YAML files', () => {
    expect([...SORTED_EVENT_YAML_FILES]).toEqual([...EVENT_YAML_FILES].sort());
    expect(SORTED_EVENT_YAML_FILES).toEqual([
      'arguments.yaml',
      'claims.yaml',
      'event.yaml',
      'evidence.yaml',
      'perspectives.yaml',
      'sources.yaml',
      'timeline.yaml',
    ]);

    const rawLf: Record<string, string> = {};
    const rawCrlf: Record<string, string> = {};
    const rawCr: Record<string, string> = {};

    for (const fileName of EVENT_YAML_FILES) {
      const content = fs.readFileSync(
        path.join(FICTIONAL_FIXTURE_DIR, fileName),
        'utf8',
      );
      const lf = normalizeLineEndings(content);
      rawLf[fileName] = lf;
      rawCrlf[fileName] = lf.replace(/\n/g, '\r\n');
      rawCr[fileName] = lf.replace(/\n/g, '\r');
    }

    const hashLf = computeEventBundleContentSha256(rawLf);
    const hashCrlf = computeEventBundleContentSha256(rawCrlf);
    const hashCr = computeEventBundleContentSha256(rawCr);

    expect(hashLf).toMatch(/^[0-9a-f]{64}$/);
    expect(hashCrlf).toBe(hashLf);
    expect(hashCr).toBe(hashLf);

    // Cross-check pure implementation against node:crypto SHA-256
    const canonicalPayload = serializeCanonicalEventYamlFiles(rawLf);
    const nodeHash = createHash('sha256')
      .update(canonicalPayload, 'utf8')
      .digest('hex');
    expect(hashLf).toBe(nodeHash);

    // Single-character mutation changes hash
    const mutated = { ...rawLf, 'event.yaml': `${rawLf['event.yaml']} ` };
    expect(computeEventBundleContentSha256(mutated)).not.toBe(hashLf);

    // Missing or extra files are rejected
    const missingOne = { ...rawLf };
    delete missingOne['timeline.yaml'];
    expect(() => computeEventBundleContentSha256(missingOne)).toThrow(/timeline\.yaml/);

    const withExtra = { ...rawLf, 'private-notes.yaml': 'secret: true\n' };
    expect(() => computeEventBundleContentSha256(withExtra)).toThrow(/private-notes\.yaml/);
  });
});
