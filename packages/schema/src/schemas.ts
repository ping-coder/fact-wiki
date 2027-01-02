import { z } from 'zod';
import {
  CHRONICLE_SCHEMA_VERSION,
  CURATION_CONFIG_SCHEMA_VERSION,
  FIGURES_REGISTRY_SCHEMA_VERSION,
  SITE_INDEX_SCHEMA_VERSION,
} from './constants.js';

// ============================================================================
// Primitive & Enum Schemas
// ============================================================================

/**
 * Canonical kebab-case identifier for events, sources, evidence, claims,
 * arguments, timeline entries, and perspectives.
 */
export const IdSchema = z
  .string()
  .min(2, 'ID must be at least 2 characters')
  .max(80, 'ID must be at most 80 characters')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'ID must be lowercase kebab-case (a-z, 0-9, single hyphens)',
  );

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must follow YYYY-MM-DD format');

export const EventEraSchema = z.enum([
  'ancient',
  'classical',
  'imperial',
  'early_modern',
  'modern',
  'contemporary',
]);

export const EventCategorySchema = z.enum([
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
]);

export const SourceTierSchema = z.enum([
  'primary',
  'contemporary',
  'archaeological',
  'secondary',
  'oral',
]);

export const EvidenceStatusSchema = z.enum([
  'verified',
  'probable',
  'contested',
  'weakened',
  'refuted',
]);

export const EvidenceCategorySchema = z.enum([
  'documentary',
  'archaeological',
  'quantitative',
  'eyewitness',
  'historiographical',
]);

export const ClaimLayerSchema = z.enum(['sub_claim', 'conclusion']);

export const ClaimStatusSchema = z.enum([
  'established',
  'probable',
  'contested',
  'weakened',
  'collapsed',
]);

export const ArgumentRelationSchema = z.enum([
  'requires',
  'supports',
  'contradicts',
  'qualifies',
]);

export const ArgumentCriticalitySchema = z.enum([
  'keystone',
  'major',
  'moderate',
  'minor',
]);

export const StatusChangeKindSchema = z.enum([
  'collapsed',
  'downgraded',
  'unchanged',
  'upgraded',
  'reinstated',
]);

export const PerspectiveStatusSchema = z.enum([
  'dominant',
  'viable',
  'pressured',
  'undermined',
]);

export const NonZeroIntYearSchema = z
  .number()
  .int()
  .refine(
    (y) => y !== 0,
    'Historical year cannot be 0 (use -1 for 1 BCE, 1 for 1 CE)',
  );

export const FigureRoleSchema = z.enum([
  'protagonist',
  'key_participant',
  'mentioned',
]);

export const TimelineScopeSchema = z.enum([
  'core',
  'context',
  'historiography',
]);

export const EventFigureRefSchema = z
  .object({
    id: IdSchema,
    name: z.string().trim().min(1).max(80),
    role: FigureRoleSchema,
    roleLabel: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

// ============================================================================
// Authoring YAML Schemas (data/events/<event-id>/*.yaml)
// ============================================================================

export const EventMetaSchema = z
  .object({
    id: IdSchema,
    title: z.string().trim().min(1),
    subtitle: z.string().trim().min(1),
    englishTitle: z.string().trim().min(1).optional(),
    dateDisplay: z.string().trim().min(1),
    startYear: z.number().int(),
    endYear: z.number().int().optional(),
    era: EventEraSchema,
    eraLabel: z.string().trim().min(1).optional(),
    region: z.string().trim().min(1),
    category: EventCategorySchema,
    summary: z.string().trim().min(10),
    coreQuestion: z.string().trim().min(5),
    methodologyNote: z.string().trim().min(5).optional(),
    tags: z.array(z.string().trim().min(1)).min(1),
    figures: z.array(EventFigureRefSchema).max(60).optional(),
    lastUpdated: IsoDateSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.endYear !== undefined && data.endYear < data.startYear) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'endYear must be greater than or equal to startYear',
        path: ['endYear'],
      });
    }
    if (data.figures) {
      const seen = new Set<string>();
      data.figures.forEach((fig, idx) => {
        if (seen.has(fig.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['figures', idx, 'id'],
            message: `Duplicate figure id in event.yaml: "${fig.id}"`,
          });
        } else {
          seen.add(fig.id);
        }
      });
    }
  });

export const SourceSchema = z
  .object({
    id: IdSchema,
    title: z.string().trim().min(1),
    author: z.string().trim().min(1),
    year: z.string().trim().min(1),
    tier: SourceTierSchema,
    archiveOrCitation: z.string().trim().min(1),
    url: z.string().url().optional(),
    reliability: z.number().min(0).max(1),
    biasNote: z.string().trim().min(3),
    excerpt: z.string().trim().min(1).optional(),
  })
  .strict();

export const SourcesFileSchema = z
  .object({
    sources: z.array(SourceSchema).min(1),
  })
  .strict();

export const EvidenceItemSchema = z
  .object({
    id: IdSchema,
    title: z.string().trim().min(1),
    summary: z.string().trim().min(5),
    detail: z.string().trim().min(10),
    sourceIds: z.array(IdSchema).min(1),
    status: EvidenceStatusSchema,
    baseConfidence: z.number().min(0).max(100),
    category: EvidenceCategorySchema,
    date: z.string().trim().min(1).optional(),
    originalQuote: z.string().trim().min(1).optional(),
    modernTranslation: z.string().trim().min(1).optional(),
    falsificationCriteria: z
      .string()
      .trim()
      .min(5, 'Every evidence item must declare explicit falsificationCriteria'),
    tags: z.array(z.string().trim().min(1)).default([]),
  })
  .strict()
  .superRefine((ev, ctx) => {
    if (ev.status !== 'refuted' && ev.baseConfidence < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['baseConfidence'],
        message:
          'Non-refuted evidence must have baseConfidence >= 1 so refutation has measurable impact',
      });
    }
    if (new Set(ev.sourceIds).size !== ev.sourceIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sourceIds'],
        message: 'sourceIds must not contain duplicate IDs',
      });
    }
  });

export const EvidenceFileSchema = z
  .object({
    evidence: z.array(EvidenceItemSchema).min(1),
  })
  .strict();

/**
 * ClaimNodeSchema intentionally uses `.strict()` and EXCLUDES any status or
 * confidence fields. Claim status and effectiveConfidence MUST ALWAYS be
 * computed live from the evidence graph by @factwiki/engine.
 */
export const ClaimNodeSchema = z
  .object({
    id: IdSchema,
    title: z.string().trim().min(1),
    statement: z.string().trim().min(5),
    detail: z.string().trim().min(10),
    layer: ClaimLayerSchema,
    priorNote: z.string().trim().min(3),
    consensusLabel: z.string().trim().min(1).optional(),
    tags: z.array(z.string().trim().min(1)).default([]),
  })
  .strict();

export const ClaimsFileSchema = z
  .object({
    claims: z.array(ClaimNodeSchema).min(1),
  })
  .strict();

export const ArgumentEdgeSchema = z
  .object({
    id: IdSchema,
    fromId: IdSchema,
    toId: IdSchema,
    relation: ArgumentRelationSchema,
    weight: z.number().min(0.1).max(1.0),
    warrant: z.string().trim().min(5),
    criticality: ArgumentCriticalitySchema.optional(),
  })
  .strict()
  .refine((arg) => arg.fromId !== arg.toId, {
    message: 'Self-loop arguments (fromId === toId) are forbidden',
    path: ['toId'],
  });

export const ArgumentsFileSchema = z
  .object({
    arguments: z.array(ArgumentEdgeSchema).min(1),
  })
  .strict();

export const TimelineEntrySchema = z
  .object({
    id: IdSchema,
    dateDisplay: z.string().trim().min(1),
    sortKey: z.string().trim().min(1),
    title: z.string().trim().min(1),
    summary: z.string().trim().min(5),
    phase: z.string().trim().min(1),
    scope: TimelineScopeSchema.optional(),
    year: NonZeroIntYearSchema.optional(),
    figureIds: z.array(IdSchema).max(30).optional(),
    evidenceIds: z.array(IdSchema).min(1),
    claimIds: z.array(IdSchema).default([]),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (entry.figureIds) {
      const seen = new Set<string>();
      entry.figureIds.forEach((fid, idx) => {
        if (seen.has(fid)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['figureIds', idx],
            message: `Duplicate figureId in timeline entry "${entry.id}": "${fid}"`,
          });
        } else {
          seen.add(fid);
        }
      });
    }
  });

export const TimelineFileSchema = z
  .object({
    timeline: z.array(TimelineEntrySchema).min(1),
  })
  .strict();

export const PerspectiveSchema = z
  .object({
    id: IdSchema,
    school: z.string().trim().min(1),
    summary: z.string().trim().min(5),
    proponents: z.array(z.string().trim().min(1)).min(1),
    reliesOnEvidenceIds: z.array(IdSchema).min(1),
    challengedByEvidenceIds: z.array(IdSchema).default([]),
    supportedClaimIds: z.array(IdSchema).min(1),
  })
  .strict();

export const PerspectivesFileSchema = z
  .object({
    perspectives: z.array(PerspectiveSchema).min(1),
  })
  .strict();

/**
 * Complete assembled raw event payload loaded from the 7 YAML files in
 * `data/events/<event-id>/`.
 */
export const EventDataSchema = z
  .object({
    event: EventMetaSchema,
    sources: z.array(SourceSchema).min(1),
    evidence: z.array(EvidenceItemSchema).min(1),
    claims: z.array(ClaimNodeSchema).min(1),
    arguments: z.array(ArgumentEdgeSchema).min(1),
    timeline: z.array(TimelineEntrySchema).min(1),
    perspectives: z.array(PerspectiveSchema).min(1),
  })
  .strict();

// ============================================================================
// Site-Level Optional Metadata Schemas (data/figures.yaml & data/curation.yaml)
// ============================================================================

export const FigureLifeStageSchema = z
  .object({
    label: z.string().trim().min(1).max(40),
    startYear: NonZeroIntYearSchema,
    endYear: NonZeroIntYearSchema.optional(),
  })
  .strict()
  .refine((s) => s.endYear === undefined || s.endYear >= s.startYear, {
    message: 'lifeStage endYear must be >= startYear',
    path: ['endYear'],
  });

export const FigureRegistryEntrySchema = z
  .object({
    id: IdSchema,
    name: z.string().trim().min(1).max(80),
    aliases: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    birthYear: NonZeroIntYearSchema.optional(),
    deathYear: NonZeroIntYearSchema.optional(),
    birthDisplay: z.string().trim().min(1).max(40).optional(),
    deathDisplay: z.string().trim().min(1).max(40).optional(),
    era: EventEraSchema.optional(),
    eraLabel: z.string().trim().min(1).max(40).optional(),
    domains: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
    briefBio: z.string().trim().min(1).max(300).optional(),
    lifeStages: z.array(FigureLifeStageSchema).max(20).optional(),
  })
  .strict()
  .superRefine((fig, ctx) => {
    if (
      fig.birthYear !== undefined &&
      fig.deathYear !== undefined &&
      fig.deathYear < fig.birthYear
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deathYear'],
        message: 'deathYear must be >= birthYear',
      });
    }
    if (fig.aliases && new Set(fig.aliases).size !== fig.aliases.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['aliases'],
        message: 'aliases must not contain duplicates',
      });
    }
  });

export const FiguresRegistryFileSchema = z
  .object({
    schemaVersion: z.literal(FIGURES_REGISTRY_SCHEMA_VERSION),
    figures: z.array(FigureRegistryEntrySchema),
  })
  .strict()
  .superRefine((reg, ctx) => {
    const seen = new Set<string>();
    reg.figures.forEach((f, idx) => {
      if (seen.has(f.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['figures', idx, 'id'],
          message: `Duplicate figure id in figures.yaml: "${f.id}"`,
        });
      } else {
        seen.add(f.id);
      }
    });
  });

export const CurationConfigFileSchema = z
  .object({
    schemaVersion: z.literal(CURATION_CONFIG_SCHEMA_VERSION),
    featuredEventIds: z.array(IdSchema).max(12).default([]),
    featuredFigureIds: z.array(IdSchema).max(12).optional(),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    if (new Set(cfg.featuredEventIds).size !== cfg.featuredEventIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['featuredEventIds'],
        message: 'featuredEventIds must not contain duplicate event IDs',
      });
    }
    if (
      cfg.featuredFigureIds &&
      new Set(cfg.featuredFigureIds).size !== cfg.featuredFigureIds.length
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['featuredFigureIds'],
        message: 'featuredFigureIds must not contain duplicate figure IDs',
      });
    }
  });

// ============================================================================
// Runtime TMS Evaluation & What-If Sandbox Schemas
// ============================================================================

export const EvidenceOverrideSchema = z
  .object({
    status: EvidenceStatusSchema,
    baseConfidence: z.number().min(0).max(100).optional(),
  })
  .strict();

export const OverrideMapSchema = z.record(IdSchema, EvidenceOverrideSchema);

export const EvaluatedEvidenceSchema = z
  .object({
    id: IdSchema,
    originalStatus: EvidenceStatusSchema,
    effectiveStatus: EvidenceStatusSchema,
    originalBaseConfidence: z.number().min(0).max(100),
    effectiveBaseConfidence: z.number().min(0).max(100),
    effectiveStrength: z.number().min(0).max(1),
    effectiveConfidence: z.number().min(0).max(100),
    isOverridden: z.boolean(),
    isBroken: z.boolean(),
  })
  .strict();

export const EdgeContributionSchema = z
  .object({
    argumentId: IdSchema,
    fromId: IdSchema,
    toId: IdSchema,
    relation: ArgumentRelationSchema,
    weight: z.number().min(0.1).max(1.0),
    premiseStrength: z.number().min(0).max(1),
    premiseBroken: z.boolean(),
    effectiveImpact: z.number(),
  })
  .strict();

export const EvaluatedClaimSchema = z
  .object({
    id: IdSchema,
    layer: ClaimLayerSchema,
    status: ClaimStatusSchema,
    effectiveStrength: z.number().min(0).max(1),
    effectiveConfidence: z.number().min(0).max(100),
    positiveMass: z.number().min(0),
    maxPositiveMass: z.number().min(0),
    positiveScore: z.number().min(0).max(1),
    requiresGate: z.number().min(0).max(1),
    defeaterMass: z.number().min(0),
    defeaterFactor: z.number().min(0).max(1),
    qualifierFactor: z.number().min(0).max(1),
    brokenRequirementIds: z.array(IdSchema),
    brokenPremiseIds: z.array(IdSchema),
    incomingContributions: z.array(EdgeContributionSchema),
  })
  .strict();

export const EvaluatedPerspectiveSchema = z
  .object({
    id: IdSchema,
    viabilityScore: z.number().min(0).max(100),
    intactReliedCount: z.number().int().min(0),
    refutedReliedCount: z.number().int().min(0),
    activeChallengeCount: z.number().int().min(0),
    avgSupportedClaimConfidence: z.number().min(0).max(100),
    status: PerspectiveStatusSchema,
  })
  .strict();

export const ClaimStatusCountsSchema = z
  .object({
    established: z.number().int().min(0),
    probable: z.number().int().min(0),
    contested: z.number().int().min(0),
    weakened: z.number().int().min(0),
    collapsed: z.number().int().min(0),
  })
  .strict();

export const EvaluationSummarySchema = z
  .object({
    totalEvidence: z.number().int().min(0),
    refutedEvidenceCount: z.number().int().min(0),
    overriddenEvidenceCount: z.number().int().min(0),
    totalClaims: z.number().int().min(0),
    totalConclusions: z.number().int().min(0),
    conclusionStatusCounts: ClaimStatusCountsSchema,
    avgConclusionConfidence: z.number().min(0).max(100),
  })
  .strict();

export const EvaluationStateSchema = z
  .object({
    eventId: IdSchema,
    overrides: OverrideMapSchema,
    evidence: z.record(IdSchema, EvaluatedEvidenceSchema),
    claims: z.record(IdSchema, EvaluatedClaimSchema),
    perspectives: z.record(IdSchema, EvaluatedPerspectiveSchema),
    summary: EvaluationSummarySchema,
  })
  .strict();

// ============================================================================
// Impact Tracing, Blast-Radius & Fragility Matrix Schemas
// ============================================================================

export const PropagationPathSchema = z
  .object({
    sourceEvidenceId: IdSchema,
    nodeIds: z.array(IdSchema).min(2),
    argumentIds: z.array(IdSchema).min(1),
    relations: z.array(ArgumentRelationSchema).min(1),
    netPolarity: z.enum(['negative', 'positive', 'qualifying']),
  })
  .strict();

export const ImpactTraceSchema = z
  .object({
    claimId: IdSchema,
    layer: ClaimLayerSchema,
    baselineStatus: ClaimStatusSchema,
    simulatedStatus: ClaimStatusSchema,
    statusChange: StatusChangeKindSchema,
    isReinstatement: z.boolean(),
    baselineStrength: z.number().min(0).max(1),
    simulatedStrength: z.number().min(0).max(1),
    strengthDelta: z.number(),
    baselineConfidence: z.number().min(0).max(100),
    simulatedConfidence: z.number().min(0).max(100),
    confidenceDelta: z.number(),
    newlyBrokenRequirements: z.array(IdSchema),
    repairedRequirements: z.array(IdSchema),
    propagationPaths: z.array(PropagationPathSchema),
    triggerEvidenceIds: z.array(IdSchema),
  })
  .strict();

export const ImpactMetricsSchema = z
  .object({
    collapsedConclusions: z.number().int().min(0),
    downgradedConclusions: z.number().int().min(0),
    reinstatedOrUpgradedConclusions: z.number().int().min(0),
    totalAffectedClaims: z.number().int().min(0),
    totalAffectedConclusions: z.number().int().min(0),
    maxConfidenceDrop: z.number().min(0).max(100),
    maxConfidenceGain: z.number().min(0).max(100),
  })
  .strict();

export const ImpactReportSchema = z
  .object({
    eventId: IdSchema,
    overrides: OverrideMapSchema,
    baseline: EvaluationStateSchema,
    simulated: EvaluationStateSchema,
    affectedClaims: z.array(ImpactTraceSchema),
    affectedConclusions: z.array(ImpactTraceSchema),
    affectedTimelineIds: z.array(IdSchema),
    affectedPerspectiveIds: z.array(IdSchema),
    metrics: ImpactMetricsSchema,
  })
  .strict();

export const EvidenceBlastRadiusSchema = z
  .object({
    evidenceId: IdSchema,
    targetStatus: EvidenceStatusSchema,
    affectedClaimIds: z.array(IdSchema),
    affectedConclusionIds: z.array(IdSchema),
    collapsedConclusionIds: z.array(IdSchema),
    downgradedConclusionIds: z.array(IdSchema),
    reinstatedConclusionIds: z.array(IdSchema),
    maxConfidenceDrop: z.number().min(0).max(100),
    maxConfidenceGain: z.number().min(0).max(100),
    totalAbsoluteDelta: z.number().min(0),
    isKeystone: z.boolean(),
    impacts: z.array(ImpactTraceSchema),
  })
  .strict();

export const ClaimVulnerabilityEntrySchema = z
  .object({
    evidenceId: IdSchema,
    confidenceDelta: z.number(),
    baselineStatus: ClaimStatusSchema,
    simulatedStatus: ClaimStatusSchema,
    statusChange: StatusChangeKindSchema,
    causesCollapse: z.boolean(),
    viaRequires: z.boolean(),
    shortestPathLength: z.number().int().min(1),
  })
  .strict();

export const ClaimVulnerabilitySchema = z
  .object({
    claimId: IdSchema,
    layer: ClaimLayerSchema,
    vulnerableTo: z.array(ClaimVulnerabilityEntrySchema),
  })
  .strict();

export const FragilityMatrixSchema = z
  .object({
    eventId: IdSchema,
    byEvidence: z.record(IdSchema, EvidenceBlastRadiusSchema),
    byClaim: z.record(IdSchema, ClaimVulnerabilitySchema),
    keystoneRanking: z.array(IdSchema),
    mostLethalEvidenceId: IdSchema.nullable(),
  })
  .strict();

// ============================================================================
// Validation & Diff Schemas (CLI + CI PR Blast-Radius Reports)
// ============================================================================

export const ValidationIssueSeveritySchema = z.enum(['error', 'warning']);

export const ValidationIssueCodeSchema = z.enum([
  'DUPLICATE_ID',
  'MISSING_REFERENCE',
  'INVALID_EDGE_LAYER',
  'CYCLE_DETECTED',
  'ORPHAN_CLAIM',
  'ZERO_POSITIVE_BASELINE',
  'DEAD_END_EVIDENCE',
  'EMPTY_FALSIFICATION_CRITERIA',
  'STRICT_IMPACT_VIOLATION',
  'EVENT_ID_MISMATCH',
]);

export const ValidationIssueSchema = z
  .object({
    code: ValidationIssueCodeSchema,
    severity: ValidationIssueSeveritySchema,
    message: z.string().min(1),
    nodeIds: z.array(z.string()).default([]),
    path: z.array(z.string()).optional(),
  })
  .strict();

export const ValidationResultSchema = z
  .object({
    eventId: IdSchema,
    valid: z.boolean(),
    errors: z.array(ValidationIssueSchema),
    warnings: z.array(ValidationIssueSchema),
    checkedEvidenceCount: z.number().int().min(0),
    verifiedRefutationPairs: z.number().int().min(0),
  })
  .strict();

export const EvidenceDiffItemSchema = z
  .object({
    evidenceId: IdSchema,
    title: z.string().min(1),
    changeType: z.enum(['added', 'removed', 'modified']),
    beforeStatus: EvidenceStatusSchema.nullable(),
    afterStatus: EvidenceStatusSchema.nullable(),
    beforeConfidence: z.number().min(0).max(100).nullable(),
    afterConfidence: z.number().min(0).max(100).nullable(),
  })
  .strict();

export const ClaimDiffItemSchema = z
  .object({
    claimId: IdSchema,
    title: z.string().min(1),
    layer: ClaimLayerSchema,
    changeType: z.enum(['added', 'removed', 'shifted', 'unchanged']),
    beforeStatus: ClaimStatusSchema.nullable(),
    afterStatus: ClaimStatusSchema.nullable(),
    statusChange: StatusChangeKindSchema.nullable(),
    beforeConfidence: z.number().min(0).max(100).nullable(),
    afterConfidence: z.number().min(0).max(100).nullable(),
    confidenceDelta: z.number().nullable(),
  })
  .strict();

export const EventDiffReportSchema = z
  .object({
    eventId: IdSchema,
    eventTitle: z.string().min(1),
    changeType: z.enum(['added', 'removed', 'modified', 'unchanged']),
    evidenceChanges: z.array(EvidenceDiffItemSchema),
    claimChanges: z.array(ClaimDiffItemSchema),
    conclusionChanges: z.array(ClaimDiffItemSchema),
  })
  .strict();

// ============================================================================
// Compiled Static JSON Bundle Schemas (apps/web/public/data/*)
// ============================================================================

export const CompiledEventLayersSchema = z
  .object({
    evidenceIds: z.array(IdSchema),
    subClaimIds: z.array(IdSchema),
    conclusionIds: z.array(IdSchema),
  })
  .strict();

export const CompiledEventSchema = z
  .object({
    schemaVersion: z.string().min(1),
    generatedAt: z.string().datetime(),
    event: EventMetaSchema,
    sources: z.array(SourceSchema).min(1),
    evidence: z.array(EvidenceItemSchema).min(1),
    claims: z.array(ClaimNodeSchema).min(1),
    arguments: z.array(ArgumentEdgeSchema).min(1),
    timeline: z.array(TimelineEntrySchema).min(1),
    perspectives: z.array(PerspectiveSchema).min(1),
    baseline: EvaluationStateSchema,
    fragility: FragilityMatrixSchema,
    topologicalOrder: z.array(IdSchema),
    layers: CompiledEventLayersSchema,
  })
  .strict();

export const ConclusionHighlightSchema = z
  .object({
    id: IdSchema,
    title: z.string().min(1),
    status: ClaimStatusSchema,
    effectiveConfidence: z.number().min(0).max(100),
  })
  .strict();

export const TopKeystoneSummarySchema = z
  .object({
    evidenceId: IdSchema,
    title: z.string().min(1),
    affectedConclusions: z.number().int().min(0),
    collapsedConclusions: z.number().int().min(0),
    maxConfidenceDrop: z.number().min(0).max(100),
  })
  .strict();

export const YearRangeSchema = z
  .object({
    minYear: z.number().int(),
    maxYear: z.number().int(),
  })
  .strict()
  .refine((r) => r.maxYear >= r.minYear, {
    message: 'maxYear must be >= minYear',
    path: ['maxYear'],
  });

export const HotReasonKindSchema = z.enum([
  'featured',
  'controversy',
  'drama',
  'depth',
  'freshness',
]);

export const HotnessBreakdownSchema = z
  .object({
    controversy: z.number().min(0).max(100),
    drama: z.number().min(0).max(100),
    depth: z.number().min(0).max(100),
    freshness: z.number().min(0).max(100),
  })
  .strict();

export const CompiledEventSummarySchema = z
  .object({
    id: IdSchema,
    title: z.string().min(1),
    subtitle: z.string().min(1),
    englishTitle: z.string().min(1).optional(),
    dateDisplay: z.string().min(1),
    startYear: z.number().int(),
    endYear: z.number().int().optional(),
    era: EventEraSchema,
    eraLabel: z.string().min(1).optional(),
    region: z.string().min(1),
    category: EventCategorySchema,
    summary: z.string().min(1),
    coreQuestion: z.string().min(1),
    tags: z.array(z.string().min(1)),
    lastUpdated: IsoDateSchema,
    publishedAt: z.string().datetime({ offset: true }).optional(),
    revision: z.number().int().min(1).optional(),
    isPreviewDraft: z.boolean(),
    featured: z.boolean(),
    featuredRank: z.number().int().min(0).optional(),
    hotnessScore: z.number().min(0).max(100),
    hotnessBreakdown: HotnessBreakdownSchema,
    hotReasonKind: HotReasonKindSchema,
    hotReason: z.string().min(1).max(60),
    figures: z.array(EventFigureRefSchema),
    coreYears: z.array(z.number().int()).min(1),
    counts: z
      .object({
        sources: z.number().int().min(0),
        evidence: z.number().int().min(0),
        subClaims: z.number().int().min(0),
        conclusions: z.number().int().min(0),
        arguments: z.number().int().min(0),
        keystones: z.number().int().min(0),
        perspectives: z.number().int().min(0),
        timeline: z.number().int().min(0),
        contradicts: z.number().int().min(0),
      })
      .strict(),
    statusBreakdown: ClaimStatusCountsSchema,
    avgConclusionConfidence: z.number().min(0).max(100),
    conclusionHighlights: z.array(ConclusionHighlightSchema),
    topKeystone: TopKeystoneSummarySchema.nullable(),
  })
  .strict();

export const CompiledFigureSummarySchema = z
  .object({
    id: IdSchema,
    name: z.string().min(1),
    aliases: z.array(z.string().min(1)),
    birthYear: NonZeroIntYearSchema.optional(),
    deathYear: NonZeroIntYearSchema.optional(),
    birthDisplay: z.string().min(1).optional(),
    deathDisplay: z.string().min(1).optional(),
    era: EventEraSchema,
    eraLabel: z.string().min(1).optional(),
    domains: z.array(z.string().min(1)),
    briefBio: z.string().min(1).optional(),
    lifeStages: z.array(FigureLifeStageSchema).optional(),
    isRegistered: z.boolean(),
    featured: z.boolean(),
    featuredRank: z.number().int().min(0).optional(),
    protagonistEventCount: z.number().int().min(0),
    keyParticipantEventCount: z.number().int().min(0),
    mentionedEventCount: z.number().int().min(0),
    totalEventCount: z.number().int().min(1),
    startYear: z.number().int(),
    endYear: z.number().int(),
    sampleEventIds: z.array(IdSchema).max(2),
  })
  .strict();

export const CompiledYearStatSchema = z
  .object({
    year: z.number().int(),
    era: EventEraSchema,
    coreEventCount: z.number().int().min(0),
    spanEventCount: z.number().int().min(0),
    coreNodeCount: z.number().int().min(0),
    contextNodeCount: z.number().int().min(0),
    historiographyNodeCount: z.number().int().min(0),
    categories: z.array(EventCategorySchema),
    figureIds: z.array(IdSchema),
  })
  .strict();

export const SiteStatsSchema = z
  .object({
    totalEvents: z.number().int().min(0),
    totalSources: z.number().int().min(0),
    totalEvidence: z.number().int().min(0),
    totalSubClaims: z.number().int().min(0),
    totalConclusions: z.number().int().min(0),
    totalArguments: z.number().int().min(0),
    totalKeystones: z.number().int().min(0),
    totalFigures: z.number().int().min(0),
  })
  .strict();

export const CompiledSiteIndexSchema = z
  .object({
    schemaVersion: z.literal(SITE_INDEX_SCHEMA_VERSION),
    generatedAt: z.string().datetime(),
    repoUrl: z.string().url(),
    stats: SiteStatsSchema,
    yearRange: YearRangeSchema.nullable(),
    events: z.array(CompiledEventSummarySchema),
    figures: z.array(CompiledFigureSummarySchema),
    yearStats: z.array(CompiledYearStatSchema),
  })
  .strict();

export const CompiledChronicleEntrySchema = z
  .object({
    eventId: IdSchema,
    eventTitle: z.string().min(1),
    eventCategory: EventCategorySchema,
    eventEra: EventEraSchema,
    entryId: IdSchema,
    year: z.number().int(),
    sortKey: z.string().min(1),
    dateDisplay: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    phase: z.string().min(1),
    scope: TimelineScopeSchema,
    evidenceCount: z.number().int().min(1),
    claimIds: z.array(IdSchema),
    figureIds: z.array(IdSchema),
    figuresInherited: z.boolean(),
  })
  .strict();

export const CompiledChronicleSchema = z
  .object({
    schemaVersion: z.literal(CHRONICLE_SCHEMA_VERSION),
    generatedAt: z.string().datetime(),
    entries: z.array(CompiledChronicleEntrySchema),
  })
  .strict();

// ============================================================================
// Published Release Manifest Schemas (data/published-manifest.json)
// ============================================================================

export const ContentSha256Schema = z
  .string()
  .regex(
    /^[0-9a-f]{64}$/,
    'contentSha256 must be a 64-character lowercase hexadecimal SHA-256 digest',
  );

/**
 * Strictly bounded public release sign-off entry. `.strict()` forbids any
 * private draft notes, reviewer comments, or internal file paths.
 */
export const PublishedManifestEntrySchema = z
  .object({
    eventId: IdSchema,
    batchId: z.string().trim().min(1, 'batchId must be a non-empty string'),
    approvedAt: z
      .string()
      .datetime({
        offset: true,
        message: 'approvedAt must be a valid ISO-8601 timestamp',
      }),
    contentSha256: ContentSha256Schema,
    revision: z.number().int().min(1).optional(),
  })
  .strict();

export const PublishedManifestSchema = z
  .object({
    schemaVersion: z.literal('1.0.0'),
    events: z.array(PublishedManifestEntrySchema),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    const seen = new Set<string>();
    manifest.events.forEach((entry, idx) => {
      if (seen.has(entry.eventId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['events', idx, 'eventId'],
          message: `Duplicate eventId in published manifest: "${entry.eventId}"`,
        });
      } else {
        seen.add(entry.eventId);
      }
    });
  });
