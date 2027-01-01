import type { z } from 'zod';
import type {
  ArgumentCriticalitySchema,
  ArgumentEdgeSchema,
  ArgumentRelationSchema,
  ArgumentsFileSchema,
  ClaimDiffItemSchema,
  ClaimLayerSchema,
  ClaimNodeSchema,
  ClaimsFileSchema,
  ClaimStatusCountsSchema,
  ClaimStatusSchema,
  ClaimVulnerabilityEntrySchema,
  ClaimVulnerabilitySchema,
  CompiledEventLayersSchema,
  CompiledEventSchema,
  CompiledEventSummarySchema,
  CompiledSiteIndexSchema,
  ConclusionHighlightSchema,
  EdgeContributionSchema,
  EvaluatedClaimSchema,
  EvaluatedEvidenceSchema,
  EvaluatedPerspectiveSchema,
  EvaluationStateSchema,
  EvaluationSummarySchema,
  EventCategorySchema,
  EventDataSchema,
  EventDiffReportSchema,
  EventEraSchema,
  EventMetaSchema,
  EvidenceBlastRadiusSchema,
  EvidenceCategorySchema,
  EvidenceDiffItemSchema,
  EvidenceFileSchema,
  EvidenceItemSchema,
  EvidenceOverrideSchema,
  EvidenceStatusSchema,
  FragilityMatrixSchema,
  ImpactMetricsSchema,
  ImpactReportSchema,
  ImpactTraceSchema,
  OverrideMapSchema,
  PerspectiveSchema,
  PerspectivesFileSchema,
  PerspectiveStatusSchema,
  PropagationPathSchema,
  PublishedManifestEntrySchema,
  PublishedManifestSchema,
  SiteStatsSchema,
  SourceSchema,
  SourcesFileSchema,
  SourceTierSchema,
  StatusChangeKindSchema,
  TimelineEntrySchema,
  TimelineFileSchema,
  TopKeystoneSummarySchema,
  ValidationIssueCodeSchema,
  ValidationIssueSchema,
  ValidationIssueSeveritySchema,
  ValidationResultSchema,
} from './schemas.js';

export type EventEra = z.infer<typeof EventEraSchema>;
export type EventCategory = z.infer<typeof EventCategorySchema>;
export type SourceTier = z.infer<typeof SourceTierSchema>;
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;
export type EvidenceCategory = z.infer<typeof EvidenceCategorySchema>;
export type ClaimLayer = z.infer<typeof ClaimLayerSchema>;
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;
export type ArgumentRelation = z.infer<typeof ArgumentRelationSchema>;
export type ArgumentCriticality = z.infer<typeof ArgumentCriticalitySchema>;
export type StatusChangeKind = z.infer<typeof StatusChangeKindSchema>;
export type PerspectiveStatus = z.infer<typeof PerspectiveStatusSchema>;

export type EventMeta = z.infer<typeof EventMetaSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type SourcesFile = z.infer<typeof SourcesFileSchema>;
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;
export type EvidenceFile = z.infer<typeof EvidenceFileSchema>;
export type ClaimNode = z.infer<typeof ClaimNodeSchema>;
export type ClaimsFile = z.infer<typeof ClaimsFileSchema>;
export type ArgumentEdge = z.infer<typeof ArgumentEdgeSchema>;
export type ArgumentsFile = z.infer<typeof ArgumentsFileSchema>;
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;
export type TimelineFile = z.infer<typeof TimelineFileSchema>;
export type Perspective = z.infer<typeof PerspectiveSchema>;
export type PerspectivesFile = z.infer<typeof PerspectivesFileSchema>;
export type EventData = z.infer<typeof EventDataSchema>;

export type EvidenceOverride = z.infer<typeof EvidenceOverrideSchema>;
export type OverrideMap = z.infer<typeof OverrideMapSchema>;
export type EvaluatedEvidence = z.infer<typeof EvaluatedEvidenceSchema>;
export type EdgeContribution = z.infer<typeof EdgeContributionSchema>;
export type EvaluatedClaim = z.infer<typeof EvaluatedClaimSchema>;
export type EvaluatedPerspective = z.infer<typeof EvaluatedPerspectiveSchema>;
export type ClaimStatusCounts = z.infer<typeof ClaimStatusCountsSchema>;
export type EvaluationSummary = z.infer<typeof EvaluationSummarySchema>;
export type EvaluationState = z.infer<typeof EvaluationStateSchema>;

export type PropagationPath = z.infer<typeof PropagationPathSchema>;
export type ImpactTrace = z.infer<typeof ImpactTraceSchema>;
export type ImpactMetrics = z.infer<typeof ImpactMetricsSchema>;
export type ImpactReport = z.infer<typeof ImpactReportSchema>;
export type EvidenceBlastRadius = z.infer<typeof EvidenceBlastRadiusSchema>;
export type ClaimVulnerabilityEntry = z.infer<
  typeof ClaimVulnerabilityEntrySchema
>;
export type ClaimVulnerability = z.infer<typeof ClaimVulnerabilitySchema>;
export type FragilityMatrix = z.infer<typeof FragilityMatrixSchema>;

export type ValidationIssueSeverity = z.infer<
  typeof ValidationIssueSeveritySchema
>;
export type ValidationIssueCode = z.infer<typeof ValidationIssueCodeSchema>;
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;
export type ValidationResult = z.infer<typeof ValidationResultSchema>;
export type EvidenceDiffItem = z.infer<typeof EvidenceDiffItemSchema>;
export type ClaimDiffItem = z.infer<typeof ClaimDiffItemSchema>;
export type EventDiffReport = z.infer<typeof EventDiffReportSchema>;

export type CompiledEventLayers = z.infer<typeof CompiledEventLayersSchema>;
export type CompiledEvent = z.infer<typeof CompiledEventSchema>;
export type ConclusionHighlight = z.infer<typeof ConclusionHighlightSchema>;
export type TopKeystoneSummary = z.infer<typeof TopKeystoneSummarySchema>;
export type CompiledEventSummary = z.infer<typeof CompiledEventSummarySchema>;
export type SiteStats = z.infer<typeof SiteStatsSchema>;
export type CompiledSiteIndex = z.infer<typeof CompiledSiteIndexSchema>;
export type PublishedManifestEntry = z.infer<
  typeof PublishedManifestEntrySchema
>;
export type PublishedManifest = z.infer<typeof PublishedManifestSchema>;
export type EventYamlFileMap = Record<
  import('./constants.js').EventYamlFileName,
  string
>;
