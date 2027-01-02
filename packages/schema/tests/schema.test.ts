import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  ArgumentsFileSchema,
  CHRONICLE_SCHEMA_VERSION,
  CURATION_CONFIG_SCHEMA_VERSION,
  ClaimNodeSchema,
  ClaimsFileSchema,
  CompiledChronicleSchema,
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  CurationConfigFileSchema,
  DEFAULT_CURATION_REL_PATH,
  DEFAULT_FIGURES_REL_PATH,
  EVENT_YAML_FILES,
  EventCategorySchema,
  EventDataSchema,
  EventMetaSchema,
  EvidenceFileSchema,
  EvidenceItemSchema,
  FIGURES_REGISTRY_SCHEMA_VERSION,
  FiguresRegistryFileSchema,
  NonZeroIntYearSchema,
  PUBLISHED_MANIFEST_SCHEMA_VERSION,
  PerspectivesFileSchema,
  PublishedManifestEntrySchema,
  PublishedManifestSchema,
  SITE_INDEX_SCHEMA_VERSION,
  SORTED_EVENT_YAML_FILES,
  SourcesFileSchema,
  TMS_CONSTANTS,
  TimelineEntrySchema,
  TimelineFileSchema,
  compareChronicleSortKeys,
  computeEventBundleContentSha256,
  formatFigureAgeForYear,
  getCenturyBucket,
  getDecadeBucket,
  inferTimelineScope,
  normalizeLineEndings,
  parseTimelineSortKeyYear,
  parseYearSlug,
  partitionHomeShowcase,
  serializeCanonicalEventYamlFiles,
  sortEventSummaries,
  type CompiledEventSummary,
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
      schemaVersion: SITE_INDEX_SCHEMA_VERSION,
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
        totalFigures: 0,
      },
      yearRange: null,
      events: [],
      figures: [],
      yearStats: [],
    });

    expect(emptyIndex.schemaVersion).toBe('1.1.0');
    expect(emptyIndex.events).toEqual([]);
    expect(emptyIndex.figures).toEqual([]);
    expect(emptyIndex.yearStats).toEqual([]);
    expect(emptyIndex.yearRange).toBeNull();
    expect(emptyIndex.stats.totalEvents).toBe(0);
    expect(emptyIndex.stats.totalFigures).toBe(0);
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
      schemaVersion: SITE_INDEX_SCHEMA_VERSION,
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
        totalFigures: 0,
      },
      yearRange: { minYear: 1042, maxYear: 1042 },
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
          isPreviewDraft: false,
          featured: false,
          hotnessScore: 55.25,
          hotnessBreakdown: {
            controversy: 35,
            drama: 85,
            depth: 40,
            freshness: 100,
          },
          hotReasonKind: 'drama',
          hotReason: '致命基石 · 推翻 -65.0%',
          figures: [],
          coreYears: [1042],
          counts: {
            sources: 3,
            evidence: 4,
            subClaims: 1,
            conclusions: 1,
            arguments: 5,
            keystones: 1,
            perspectives: 1,
            timeline: 1,
            contradicts: 1,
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
      figures: [],
      yearStats: [
        {
          year: 1042,
          era: 'imperial',
          coreEventCount: 1,
          spanEventCount: 0,
          coreNodeCount: 1,
          contextNodeCount: 0,
          historiographyNodeCount: 0,
          categories: ['archaeological_dating'],
          figureIds: [],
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

  it('validates EventMetaSchema figures, TimelineEntrySchema scope/year/figureIds, and site-level figures/curation/chronicle schemas', () => {
    expect(SITE_INDEX_SCHEMA_VERSION).toBe('1.1.0');
    expect(CHRONICLE_SCHEMA_VERSION).toBe('1.0.0');
    expect(FIGURES_REGISTRY_SCHEMA_VERSION).toBe('1.0.0');
    expect(CURATION_CONFIG_SCHEMA_VERSION).toBe('1.0.0');
    expect(DEFAULT_FIGURES_REL_PATH).toBe('data/figures.yaml');
    expect(DEFAULT_CURATION_REL_PATH).toBe('data/curation.yaml');

    expect(() => NonZeroIntYearSchema.parse(0)).toThrow();
    expect(NonZeroIntYearSchema.parse(-260)).toBe(-260);
    expect(NonZeroIntYearSchema.parse(1906)).toBe(1906);

    const baseEvent = EventMetaSchema.parse(readFixtureYaml('event.yaml'));
    expect(baseEvent.figures).toBeUndefined();

    const withFigures = EventMetaSchema.parse({
      ...baseEvent,
      figures: [
        { id: 'fig-alpha', name: '人物甲', role: 'protagonist', roleLabel: '传主' },
        { id: 'fig-beta', name: '人物乙', role: 'key_participant' },
      ],
    });
    expect(withFigures.figures).toHaveLength(2);

    // Duplicate figure id in event.yaml must fail
    expect(() =>
      EventMetaSchema.parse({
        ...baseEvent,
        figures: [
          { id: 'fig-dup', name: '甲', role: 'protagonist' },
          { id: 'fig-dup', name: '甲', role: 'mentioned' },
        ],
      }),
    ).toThrow(/Duplicate figure id/);

    // Extra field on EventFigureRef must fail (.strict())
    expect(() =>
      EventMetaSchema.parse({
        ...baseEvent,
        figures: [
          { id: 'fig-a', name: '甲', role: 'protagonist', secret: 'nope' },
        ],
      }),
    ).toThrow();

    // TimelineEntrySchema optional scope/year/figureIds + dedup + non-zero year
    const validTl = TimelineEntrySchema.parse({
      id: 'tl-test-1',
      dateDisplay: '公元前 260 年 9 月',
      sortKey: '-0260-09-01',
      title: '长平决战',
      summary: '用于校验公元前负年份与节点人物细化的示例节点。',
      phase: '决战阶段',
      scope: 'core',
      year: -260,
      figureIds: ['fig-alpha', 'fig-beta'],
      evidenceIds: ['ev-1'],
    });
    expect(validTl.scope).toBe('core');
    expect(validTl.year).toBe(-260);

    expect(() =>
      TimelineEntrySchema.parse({ ...validTl, year: 0 }),
    ).toThrow();
    expect(() =>
      TimelineEntrySchema.parse({
        ...validTl,
        figureIds: ['fig-alpha', 'fig-alpha'],
      }),
    ).toThrow(/Duplicate figureId/);

    // FiguresRegistryFileSchema
    const reg = FiguresRegistryFileSchema.parse({
      schemaVersion: '1.0.0',
      figures: [
        {
          id: 'fig-alpha',
          name: '人物甲',
          aliases: ['字甲', '号甲'],
          birthYear: 1893,
          deathYear: 1976,
          era: 'modern',
          domains: ['思想文化'],
          briefBio: '简短客观人物小传。',
          lifeStages: [{ label: '早年', startYear: 1893, endYear: 1901 }],
        },
      ],
    });
    expect(reg.figures).toHaveLength(1);

    expect(() =>
      FiguresRegistryFileSchema.parse({
        schemaVersion: '1.0.0',
        figures: [
          { id: 'fig-bad', name: '甲', birthYear: 1920, deathYear: 1910 },
        ],
      }),
    ).toThrow(/deathYear/);

    expect(() =>
      FiguresRegistryFileSchema.parse({
        schemaVersion: '1.0.0',
        figures: [
          { id: 'fig-a', name: '甲', aliases: ['别名', '别名'] },
        ],
      }),
    ).toThrow(/aliases/);

    expect(() =>
      FiguresRegistryFileSchema.parse({
        schemaVersion: '1.0.0',
        figures: [
          { id: 'fig-a', name: '甲' },
          { id: 'fig-a', name: '乙' },
        ],
      }),
    ).toThrow(/Duplicate figure id/);

    // CurationConfigFileSchema
    const cur = CurationConfigFileSchema.parse({
      schemaVersion: '1.0.0',
      featuredEventIds: ['ev-one', 'ev-two'],
      featuredFigureIds: ['fig-alpha'],
    });
    expect(cur.featuredEventIds).toEqual(['ev-one', 'ev-two']);
    expect(() =>
      CurationConfigFileSchema.parse({
        schemaVersion: '1.0.0',
        featuredEventIds: ['ev-one', 'ev-one'],
      }),
    ).toThrow(/duplicate/);

    // CompiledChronicleSchema
    const chronicle = CompiledChronicleSchema.parse({
      schemaVersion: CHRONICLE_SCHEMA_VERSION,
      generatedAt: '2027-01-02T04:00:00.000Z',
      entries: [],
    });
    expect(chronicle.entries).toEqual([]);
  });

  it('implements parseTimelineSortKeyYear, compareChronicleSortKeys, parseYearSlug, formatFigureAgeForYear, and decade/century buckets', () => {
    expect(parseTimelineSortKeyYear('1906-12-04-01')).toBe(1906);
    expect(parseTimelineSortKeyYear('-0260-09-01')).toBe(-260);
    expect(parseTimelineSortKeyYear('0079-08-24')).toBe(79);
    expect(parseTimelineSortKeyYear('0000-01-01')).toBeNull();
    expect(parseTimelineSortKeyYear('undated-entry')).toBeNull();

    // BCE sorting must place -500 before -260 before 79 before 1906
    const unsorted = [
      { year: 1906, sortKey: '1906-12-04-01', eventId: 'e1', entryId: 't4' },
      { year: -260, sortKey: '-0260-09-01', eventId: 'e1', entryId: 't2' },
      { year: 79, sortKey: '0079-08-24', eventId: 'e1', entryId: 't3' },
      { year: -500, sortKey: '-0500-01-01', eventId: 'e1', entryId: 't1' },
      { year: -260, sortKey: '-0260-04-01', eventId: 'e1', entryId: 't2a' },
    ];
    const sorted = [...unsorted].sort(compareChronicleSortKeys);
    expect(sorted.map((x) => x.entryId)).toEqual(['t1', 't2a', 't2', 't3', 't4']);

    // parseYearSlug normalization & rejection
    expect(parseYearSlug('1906')).toEqual({
      valid: true,
      year: 1906,
      canonicalSlug: '1906',
      needsRedirect: false,
    });
    expect(parseYearSlug('-260')).toEqual({
      valid: true,
      year: -260,
      canonicalSlug: '-260',
      needsRedirect: false,
    });
    expect(parseYearSlug('260bce')).toEqual({
      valid: true,
      year: -260,
      canonicalSlug: '-260',
      needsRedirect: true,
    });
    expect(parseYearSlug('0260BCE')).toEqual({
      valid: true,
      year: -260,
      canonicalSlug: '-260',
      needsRedirect: true,
    });
    expect(parseYearSlug('-0260')).toEqual({
      valid: true,
      year: -260,
      canonicalSlug: '-260',
      needsRedirect: true,
    });
    expect(parseYearSlug('79ce')).toEqual({
      valid: true,
      year: 79,
      canonicalSlug: '79',
      needsRedirect: true,
    });
    expect(parseYearSlug('79ad')).toEqual({
      valid: true,
      year: 79,
      canonicalSlug: '79',
      needsRedirect: true,
    });
    expect(parseYearSlug('+79')).toEqual({
      valid: true,
      year: 79,
      canonicalSlug: '79',
      needsRedirect: true,
    });
    expect(parseYearSlug('0079')).toEqual({
      valid: true,
      year: 79,
      canonicalSlug: '79',
      needsRedirect: true,
    });
    for (const invalid of ['abc', '0', '0bce', '-0', '1906.5', '', '-260bce']) {
      expect(parseYearSlug(invalid).valid, `slug "${invalid}" should be invalid`).toBe(false);
    }

    // formatFigureAgeForYear
    expect(formatFigureAgeForYear(undefined, undefined, 1906)).toBeNull();
    expect(formatFigureAgeForYear(1893, 1976, 1890)).toBe('生前');
    expect(formatFigureAgeForYear(1893, 1976, 1893)).toBe('0 岁');
    expect(formatFigureAgeForYear(1893, 1976, 1906)).toBe('12–13 岁');
    expect(formatFigureAgeForYear(1893, 1976, 1910)).toBe('16–17 岁');
    expect(formatFigureAgeForYear(1893, 1976, 1980)).toBe('身后');
    // Across BCE/CE without year 0: born -1 (1 BCE), at year 1 (1 CE) -> 1 year elapsed -> 0-1 岁
    expect(formatFigureAgeForYear(-1, 50, 1)).toBe('0–1 岁');
    expect(formatFigureAgeForYear(-10, 50, 10)).toBe('18–19 岁');

    // Decade & century buckets
    expect(getDecadeBucket(1906)).toEqual({
      key: '1900s',
      label: '1900s',
      startYear: 1900,
      endYear: 1909,
    });
    expect(getDecadeBucket(-260)).toEqual({
      key: '-260s',
      label: '前260s',
      startYear: -269,
      endYear: -260,
    });
    expect(getCenturyBucket(1906).label).toBe('20世纪');
    expect(getCenturyBucket(1900).label).toBe('19世纪');
    expect(getCenturyBucket(-260).label).toBe('公元前3世纪');
  });

  it('infers timeline scope accurately across all 35 Wave 1 phase/year/span matrix scenarios in memory', () => {
    const spanBirth = { startYear: 1893, endYear: 1901 };
    const spanFather = { startYear: 1906, endYear: 1909 };
    const spanFamine = { startYear: 1906, endYear: 1910 };
    const spanSishu = { startYear: 1902, endYear: 1906 };

    const matrix: ReadonlyArray<{
      id: string;
      sortKey: string;
      phase: string;
      span: { startYear: number; endYear?: number };
      expected: 'core' | 'context' | 'historiography';
    }> = [
      // Span 1893..1901 (8 entries: 4 core, 4 context, 0 historiography)
      { id: 'tl-mb93-01-house-1878', sortKey: '1878-01-01-01', phase: '家世背景', span: spanBirth, expected: 'context' },
      { id: 'tl-mb93-02-grandmother-1884', sortKey: '1884-05-01-01', phase: '家世背景', span: spanBirth, expected: 'context' },
      { id: 'tl-mb93-03-divide-1888', sortKey: '1888-01-01-01', phase: '家世背景', span: spanBirth, expected: 'context' },
      { id: 'tl-mb93-04-birth-1893', sortKey: '1893-12-26-01', phase: '诞生与童年', span: spanBirth, expected: 'core' },
      { id: 'tl-mb93-05-fostering-1895', sortKey: '1893-12-27-01', phase: '诞生与童年', span: spanBirth, expected: 'core' },
      { id: 'tl-mb93-06-zemin-1896', sortKey: '1896-04-03-01', phase: '诞生与童年', span: spanBirth, expected: 'core' },
      { id: 'tl-mb93-07-trade-1900', sortKey: '1900-01-01-01', phase: '家境转折', span: spanBirth, expected: 'core' },
      { id: 'tl-mb93-08-later-boundary', sortKey: '1904-01-01-01', phase: '后续对照与边界', span: spanBirth, expected: 'context' },

      // Span 1906..1909 (9 entries: 5 core, 2 context, 2 historiography)
      { id: 'tl-mf06-01', sortKey: '1906-12-01-01', phase: '辍学劳作', span: spanFather, expected: 'core' },
      { id: 'tl-mf06-02', sortKey: '1906-12-15-01', phase: '父子冲突', span: spanFather, expected: 'core' },
      { id: 'tl-mf06-03', sortKey: '1907-06-01-01', phase: '辍学劳作', span: spanFather, expected: 'core' },
      { id: 'tl-mf06-04', sortKey: '1907-11-15-01', phase: '包办婚姻', span: spanFather, expected: 'core' },
      { id: 'tl-mf06-05', sortKey: '1909-09-01-01', phase: '复学启蒙', span: spanFather, expected: 'core' },
      { id: 'tl-mf06-06', sortKey: '1910-02-11-01', phase: '衔接与终结', span: spanFather, expected: 'context' },
      { id: 'tl-mf06-07', sortKey: '1910-03-01-01', phase: '衔接与终结', span: spanFather, expected: 'context' },
      { id: 'tl-mf06-08', sortKey: '1936-09-01-01', phase: '史料生成', span: spanFather, expected: 'historiography' },
      { id: 'tl-mf06-09', sortKey: '1941-01-01-01', phase: '史料生成', span: spanFather, expected: 'historiography' },

      // Span 1906..1910 (9 entries: 9 core, 0 context, 0 historiography)
      { id: 'tl-mh06-01', sortKey: '1906-05-13-01', phase: '1906年灾荒与会党起义', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-02', sortKey: '1906-12-04-01', phase: '1906年灾荒与会党起义', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-03', sortKey: '1906-12-31-01', phase: '1906年灾荒与会党起义', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-04', sortKey: '1909-07-15-01', phase: '1909—1910年米荒酝酿', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-05', sortKey: '1910-03-12-01', phase: '1909—1910年米荒酝酿', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-06', sortKey: '1910-04-13-01', phase: '长沙抢米风潮高潮', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-07', sortKey: '1910-04-17-01', phase: '镇压与县域余波', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-08', sortKey: '1910-05-27-01', phase: '官绅清算与善后', span: spanFamine, expected: 'core' },
      { id: 'tl-mh06-09', sortKey: '1910-06-26-01', phase: '官绅清算与善后', span: spanFamine, expected: 'core' },

      // Span 1902..1906 (9 entries: 6 core, 1 context, 2 historiography)
      { id: 'tl-ms02-01', sortKey: '1902-03-01-01', phase: '私塾启蒙', span: spanSishu, expected: 'core' },
      { id: 'tl-ms02-02', sortKey: '1904-01-13-01', phase: '制度背景', span: spanSishu, expected: 'core' },
      { id: 'tl-ms02-03', sortKey: '1904-05-01-01', phase: '反抗与冲突', span: spanSishu, expected: 'core' },
      { id: 'tl-ms02-04', sortKey: '1904-09-01-01', phase: '阅读拓展', span: spanSishu, expected: 'core' },
      { id: 'tl-ms02-05', sortKey: '1905-09-02-01', phase: '制度转折', span: spanSishu, expected: 'core' },
      { id: 'tl-ms02-06', sortKey: '1906-09-01-01', phase: '辍学过渡', span: spanSishu, expected: 'core' },
      { id: 'tl-ms02-07', sortKey: '1909-09-01-01', phase: '口径衔接', span: spanSishu, expected: 'context' },
      { id: 'tl-ms02-08', sortKey: '1936-07-01-01', phase: '史料生成', span: spanSishu, expected: 'historiography' },
      { id: 'tl-ms02-09', sortKey: '2006-05-25-01', phase: '遗产与边界', span: spanSishu, expected: 'historiography' },
    ];

    expect(matrix).toHaveLength(35);

    const counts = { core: 0, context: 0, historiography: 0 };
    const scopesById = new Map<string, string>();

    for (const item of matrix) {
      const y = parseTimelineSortKeyYear(item.sortKey);
      expect(y, `sortKey "${item.sortKey}" should parse to a valid year`).not.toBeNull();
      const scope = inferTimelineScope({ phase: item.phase }, y!, item.span);
      expect(scope, `entry "${item.id}" inferred scope`).toBe(item.expected);
      counts[scope] += 1;
      scopesById.set(item.id, scope);
    }

    expect(counts).toEqual({ core: 24, context: 7, historiography: 4 });
    expect(scopesById.get('tl-ms02-08')).toBe('historiography');
    expect(scopesById.get('tl-ms02-09')).toBe('historiography');
    expect(scopesById.get('tl-mf06-08')).toBe('historiography');
    expect(scopesById.get('tl-mf06-09')).toBe('historiography');
    expect(scopesById.get('tl-mb93-01-house-1878')).toBe('context');
    expect(scopesById.get('tl-mf06-06')).toBe('context');

    // Explicit override always takes precedence (e.g., explicit scope: context on tl-ms02-02)
    expect(
      inferTimelineScope(
        { scope: 'context', phase: '制度背景' },
        1904,
        spanSishu,
      ),
    ).toBe('context');
    // Historiography phase keyword takes precedence even inside event span
    expect(
      inferTimelineScope({ phase: '史料形成' }, 1904, spanSishu),
    ).toBe('historiography');
    // Single-year span (omitted endYear) & BCE negative years
    expect(
      inferTimelineScope({ phase: '决战阶段' }, -260, { startYear: -260 }),
    ).toBe('core');
    expect(
      inferTimelineScope({ phase: '战前酝酿' }, -262, { startYear: -260 }),
    ).toBe('context');
  });

  it('implements sortEventSummaries (all 5 modes) and partitionHomeShowcase (N=0,1,2,3,4,5,6,8 + featured)', () => {
    const makeSummary = (
      id: string,
      opts: Partial<CompiledEventSummary> = {},
    ): CompiledEventSummary => ({
      id,
      title: `Title ${id}`,
      subtitle: 'Subtitle',
      dateDisplay: '1900年',
      startYear: 1900,
      era: 'modern',
      region: '湖南',
      category: 'social_history',
      summary: 'Summary text long enough for schema.',
      coreQuestion: 'Core question?',
      tags: ['tag'],
      lastUpdated: '2027-01-01',
      publishedAt: '2027-01-01T00:00:00.000Z',
      revision: 1,
      isPreviewDraft: false,
      featured: false,
      hotnessScore: 50,
      hotnessBreakdown: { controversy: 40, drama: 40, depth: 50, freshness: 80 },
      hotReasonKind: 'controversy',
      hotReason: '高争议 · 2 项存疑命题',
      figures: [],
      coreYears: [1900],
      counts: {
        sources: 10,
        evidence: 10,
        subClaims: 2,
        conclusions: 2,
        arguments: 10,
        keystones: 1,
        perspectives: 2,
        timeline: 4,
        contradicts: 2,
      },
      statusBreakdown: {
        established: 1,
        probable: 1,
        contested: 0,
        weakened: 0,
        collapsed: 0,
      },
      avgConclusionConfidence: 75,
      conclusionHighlights: [],
      topKeystone: null,
      ...opts,
    });

    expect(partitionHomeShowcase([])).toEqual({ mode: 'empty', hot: [], latest: [] });

    const items = Array.from({ length: 8 }, (_, idx) =>
      makeSummary(`ev-${idx + 1}`, {
        startYear: 1900 + idx,
        publishedAt: `2027-01-0${idx + 1}T00:00:00.000Z`,
        hotnessScore: 80 - idx * 5,
        hotnessBreakdown: {
          controversy: 30 + idx * 7,
          drama: 50,
          depth: 50,
          freshness: 90,
        },
        counts: {
          sources: 10,
          evidence: 5 + idx * 3,
          subClaims: 2,
          conclusions: 2,
          arguments: 10,
          keystones: 1,
          perspectives: 2,
          timeline: 4,
          contradicts: 1,
        },
      }),
    );

    // Compact split N=1..5: zero overlap between hot & latest
    for (const n of [1, 2, 3, 4, 5]) {
      const part = partitionHomeShowcase(items.slice(0, n));
      expect(part.mode).toBe('compact_split');
      expect(part.hot.length + part.latest.length).toBe(n);
      const hotIds = new Set(part.hot.map((e) => e.id));
      for (const l of part.latest) {
        expect(hotIds.has(l.id)).toBe(false);
      }
    }
    expect(partitionHomeShowcase(items.slice(0, 4)).hot).toHaveLength(2);
    expect(partitionHomeShowcase(items.slice(0, 4)).latest).toHaveLength(2);

    // Full mode N=6 (slot 3) and N=8 (slot 4)
    const p6 = partitionHomeShowcase(items.slice(0, 6));
    expect(p6.mode).toBe('full');
    expect(p6.latest).toHaveLength(3);
    expect(p6.hot).toHaveLength(3);
    // Non-overlapping hot items prioritized (ev-1, ev-2, ev-3 vs latest ev-6, ev-5, ev-4)
    expect(p6.hot.map((e) => e.id)).toEqual(['ev-1', 'ev-2', 'ev-3']);

    // Featured priority in N=8 even if featured item is also in latest
    const itemsWithFeatured = items.map((e) =>
      e.id === 'ev-8' ? { ...e, featured: true, featuredRank: 0 } : e,
    );
    const p8 = partitionHomeShowcase(itemsWithFeatured);
    expect(p8.mode).toBe('full');
    expect(p8.latest).toHaveLength(4);
    expect(p8.hot).toHaveLength(4);
    expect(p8.hot[0]?.id).toBe('ev-8');

    // Sorting modes
    expect(sortEventSummaries(items.slice(0, 3), 'chronological').map((e) => e.id)).toEqual([
      'ev-1',
      'ev-2',
      'ev-3',
    ]);
    expect(sortEventSummaries(items.slice(0, 3), 'latest').map((e) => e.id)).toEqual([
      'ev-3',
      'ev-2',
      'ev-1',
    ]);
    expect(sortEventSummaries(items.slice(0, 3), 'hot').map((e) => e.id)).toEqual([
      'ev-1',
      'ev-2',
      'ev-3',
    ]);
    expect(sortEventSummaries(items.slice(0, 3), 'controversy').map((e) => e.id)).toEqual([
      'ev-3',
      'ev-2',
      'ev-1',
    ]);
    expect(sortEventSummaries(items.slice(0, 3), 'evidence').map((e) => e.id)).toEqual([
      'ev-3',
      'ev-2',
      'ev-1',
    ]);
  });
});
