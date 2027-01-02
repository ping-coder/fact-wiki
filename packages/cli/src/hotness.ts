import type {
  EvaluationState,
  EventData,
  HotReasonKind,
  HotnessBreakdown,
  TopKeystoneSummary,
} from '@factwiki/schema';
import { clamp01, clamp100, round2 } from '@factwiki/engine';

export interface HotnessComputationInput {
  eventData: EventData;
  baseline: EvaluationState;
  topKeystone: TopKeystoneSummary | null;
  conclusionCount: number;
  generatedAt: string;
  publishedAt?: string;
  isPreviewDraft: boolean;
  featured: boolean;
}

export interface HotnessComputationResult {
  hotnessScore: number;
  hotnessBreakdown: HotnessBreakdown;
  hotReasonKind: HotReasonKind;
  hotReason: string;
}

const MS_PER_DAY = 86_400_000;
const HALF_LIFE_DAYS = 30;

/**
 * Deterministic TMS Epistemic Heat Index (SDD §2.2).
 * Never calls `Date.now()` — strictly anchored to `generatedAt`.
 */
export function computeEventHotness(
  input: HotnessComputationInput,
): HotnessComputationResult {
  const {
    eventData,
    baseline,
    topKeystone,
    conclusionCount,
    generatedAt,
    publishedAt,
    isPreviewDraft,
    featured,
  } = input;

  const refMs = Date.parse(generatedAt);
  let anchorMs = refMs;
  if (publishedAt) {
    anchorMs = Date.parse(publishedAt);
  } else if (isPreviewDraft) {
    anchorMs = refMs;
  } else {
    anchorMs = Date.parse(`${eventData.event.lastUpdated}T00:00:00.000Z`);
  }

  const rawAgeDays =
    Number.isFinite(refMs) && Number.isFinite(anchorMs)
      ? (refMs - anchorMs) / MS_PER_DAY
      : 0;
  const ageDays = Math.max(0, rawAgeDays);

  // 1. Controversy S_C (weight 0.35)
  const evaluatedClaims = Object.values(baseline.claims);
  const contestedClaimsCount = evaluatedClaims.filter(
    (c) => c.status === 'contested' || c.status === 'weakened',
  ).length;
  const cClaim = contestedClaimsCount / Math.max(1, eventData.claims.length);

  const evaluatedEvidence = Object.values(baseline.evidence);
  const contestedEvCount = evaluatedEvidence.filter(
    (e) =>
      e.effectiveStatus === 'contested' || e.effectiveStatus === 'weakened',
  ).length;
  const cEv = contestedEvCount / Math.max(1, eventData.evidence.length);

  const contradictsCount = eventData.arguments.filter(
    (a) => a.relation === 'contradicts',
  ).length;
  const cEdge = clamp01(
    contradictsCount / Math.max(1, eventData.arguments.length) / 0.3,
  );

  const cPersp = clamp01(Math.max(0, eventData.perspectives.length - 1) / 4);

  const sControversy = round2(
    100 * clamp01(0.35 * cClaim + 0.25 * cEv + 0.2 * cEdge + 0.2 * cPersp),
  );

  // 2. Drama S_Dr (weight 0.30)
  const dMax = topKeystone?.maxConfidenceDrop ?? 0;
  const nCollapsed = topKeystone?.collapsedConclusions ?? 0;
  const nAffected = topKeystone?.affectedConclusions ?? 0;
  const nConcl = Math.max(1, conclusionCount);

  const sDrama = round2(
    100 *
      clamp01(
        0.6 * clamp01(dMax / 80) +
          0.25 * (nCollapsed / nConcl) +
          0.15 * (nAffected / nConcl),
      ),
  );

  // 3. Depth S_De (weight 0.20)
  const nSize =
    eventData.sources.length +
    eventData.evidence.length +
    eventData.arguments.length;
  const sDepth = round2(
    100 * clamp01(Math.log(1 + nSize / 10) / Math.log(1 + 150 / 10)),
  );

  // 4. Freshness S_F (weight 0.15, 30-day half-life)
  const sFreshness = round2(100 * Math.pow(0.5, ageDays / HALF_LIFE_DAYS));

  // Weighted total score
  const hotnessScore = clamp100(
    round2(
      0.35 * sControversy +
        0.3 * sDrama +
        0.2 * sDepth +
        0.15 * sFreshness,
    ),
  );

  // Explainable hotReason selection
  let hotReasonKind: HotReasonKind;
  let hotReason: string;

  if (featured) {
    hotReasonKind = 'featured';
    hotReason = '编辑精选';
  } else if (
    Math.max(sControversy, sDrama, sDepth) < 40 &&
    sFreshness >= 70
  ) {
    hotReasonKind = 'freshness';
    hotReason = '近期新上架';
  } else {
    const wC = round2(0.35 * sControversy);
    const wDr = round2(0.3 * sDrama);
    const wDe = round2(0.2 * sDepth);

    // Tie-break: controversy > drama > depth
    if (wC >= wDr && wC >= wDe) {
      hotReasonKind = 'controversy';
      hotReason =
        eventData.perspectives.length >= 4
          ? `高争议 · ${eventData.perspectives.length} 学派对垒`
          : `高争议 · ${contestedClaimsCount} 项存疑命题`;
    } else if (wDr >= wDe) {
      hotReasonKind = 'drama';
      hotReason =
        topKeystone && topKeystone.collapsedConclusions > 0
          ? `致命基石 · 推翻 -${topKeystone.maxConfidenceDrop.toFixed(1)}%`
          : `强推翻张力 · -${dMax.toFixed(1)}%`;
    } else {
      hotReasonKind = 'depth';
      hotReason = `档案厚重 · ${eventData.evidence.length} 条论据`;
    }
  }

  return {
    hotnessScore,
    hotnessBreakdown: {
      controversy: sControversy,
      drama: sDrama,
      depth: sDepth,
      freshness: sFreshness,
    },
    hotReasonKind,
    hotReason,
  };
}
