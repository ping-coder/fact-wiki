import {
  TMS_CONSTANTS,
  type ClaimStatusCounts,
  type EdgeContribution,
  type EvaluatedClaim,
  type EvaluatedEvidence,
  type EvaluatedPerspective,
  type EvaluationState,
  type EventData,
  type OverrideMap,
} from '@factwiki/schema';
import { buildGraphIndex, topologicalSortEvent } from './graph.js';
import {
  clamp01,
  clamp100,
  classifyClaimStatus,
  classifyPerspectiveStatus,
  cleanZero,
  computeEvidenceStrength,
  round2,
} from './math.js';

function cloneOverrides(overrides?: OverrideMap): OverrideMap {
  if (!overrides) return {};
  const copy: OverrideMap = {};
  for (const [id, ov] of Object.entries(overrides)) {
    copy[id] =
      ov.baseConfidence !== undefined
        ? { status: ov.status, baseConfidence: ov.baseConfidence }
        : { status: ov.status };
  }
  return copy;
}

/**
 * Deterministically evaluate an event's entire epistemic graph (Evidence -> sub_claim -> conclusion)
 * and historiographical perspectives under an optional What-If OverrideMap.
 *
 * Implements docs/architecture.md §3 verbatim using TMS_CONSTANTS.
 */
export function evaluateEvent(
  event: EventData,
  overrides?: OverrideMap,
): EvaluationState {
  const { order, cycle } = topologicalSortEvent(event);
  if (cycle !== null) {
    throw new Error(
      `Cannot evaluate cyclic epistemic graph in event "${event.event.id}": ${cycle.join(' -> ')}`,
    );
  }

  const normalizedOverrides = cloneOverrides(overrides);
  const { incoming } = buildGraphIndex(event);

  const evidenceById = new Map(event.evidence.map((e) => [e.id, e]));
  const claimById = new Map(event.claims.map((c) => [c.id, c]));

  const evaluatedEvidence: Record<string, EvaluatedEvidence> = {};
  const evaluatedClaims: Record<string, EvaluatedClaim> = {};

  // Step 1: Evaluate all Evidence nodes
  let refutedEvidenceCount = 0;
  let overriddenEvidenceCount = 0;

  for (const ev of event.evidence) {
    const ov = normalizedOverrides[ev.id];
    const effectiveStatus = ov ? ov.status : ev.status;
    const effectiveBaseConfidence =
      ov?.baseConfidence !== undefined ? ov.baseConfidence : ev.baseConfidence;
    const effectiveStrength = computeEvidenceStrength(
      effectiveStatus,
      effectiveBaseConfidence,
    );
    const effectiveConfidence = round2(effectiveStrength * 100);
    const isOverridden =
      effectiveStatus !== ev.status ||
      effectiveBaseConfidence !== ev.baseConfidence;
    const isBroken = effectiveStatus === 'refuted' || effectiveStrength === 0;

    if (isBroken) refutedEvidenceCount += 1;
    if (isOverridden) overriddenEvidenceCount += 1;

    evaluatedEvidence[ev.id] = {
      id: ev.id,
      originalStatus: ev.status,
      effectiveStatus,
      originalBaseConfidence: ev.baseConfidence,
      effectiveBaseConfidence,
      effectiveStrength,
      effectiveConfidence,
      isOverridden,
      isBroken,
    };
  }

  // Step 2: Evaluate all Claim nodes (sub_claim -> conclusion) in topological order
  const alpha = TMS_CONSTANTS.POSITIVE_RELATIVE_ALPHA;
  const halfSatK = TMS_CONSTANTS.POSITIVE_HALF_SATURATION_K;
  const reqFloor = TMS_CONSTANTS.REQUIRES_INTACT_FLOOR;
  const reqExp = TMS_CONSTANTS.REQUIRES_DEGRADATION_EXPONENT;
  const collapseCap = TMS_CONSTANTS.COLLAPSE_CAP;
  const collapseDecay = TMS_CONSTANTS.COLLAPSE_ADDITIONAL_DECAY;
  const defeaterBeta = TMS_CONSTANTS.DEFEATER_BETA;
  const qualifierLambda = TMS_CONSTANTS.QUALIFIER_LAMBDA;

  for (const nodeId of order) {
    const claim = claimById.get(nodeId);
    if (!claim) continue; // Evidence node already evaluated

    const incomingEdges = incoming.get(claim.id) ?? [];

    let maxPositiveMass = 0;
    let positiveMass = 0;
    let requiresGate = 1;
    let defeaterMass = 0;
    let qualifierFactor = 1;
    let brokenRequiresEdgeCount = 0;

    const brokenRequirementIdSet = new Set<string>();
    const brokenPremiseIdSet = new Set<string>();
    const incomingContributions: EdgeContribution[] = [];

    for (const edge of incomingEdges) {
      let premiseStrength = 0;
      let premiseBroken = false;

      if (evidenceById.has(edge.fromId)) {
        const evState = evaluatedEvidence[edge.fromId];
        if (evState) {
          premiseStrength = evState.effectiveStrength;
          premiseBroken = evState.isBroken;
        }
      } else {
        const claimState = evaluatedClaims[edge.fromId];
        if (claimState) {
          premiseStrength = claimState.effectiveStrength;
          premiseBroken = claimState.status === 'collapsed';
        }
      }

      if (premiseBroken) {
        brokenPremiseIdSet.add(edge.fromId);
      }

      let effectiveImpact = 0;

      if (edge.relation === 'requires') {
        maxPositiveMass += edge.weight;
        positiveMass += edge.weight * premiseStrength;
        effectiveImpact = cleanZero(edge.weight * premiseStrength);

        if (premiseBroken) {
          brokenRequiresEdgeCount += 1;
          brokenRequirementIdSet.add(edge.fromId);
        } else {
          const intactFactor =
            premiseStrength <= 0
              ? reqFloor
              : reqFloor +
                (1 - reqFloor) * Math.pow(premiseStrength, reqExp * edge.weight);
          requiresGate *= intactFactor;
        }
      } else if (edge.relation === 'supports') {
        maxPositiveMass += edge.weight;
        positiveMass += edge.weight * premiseStrength;
        effectiveImpact = cleanZero(edge.weight * premiseStrength);
      } else if (edge.relation === 'contradicts') {
        const defeat = edge.weight * premiseStrength;
        defeaterMass += defeat;
        effectiveImpact = cleanZero(-defeat);
      } else if (edge.relation === 'qualifies') {
        const attenuation = qualifierLambda * edge.weight * (1 - premiseStrength);
        qualifierFactor *= 1 - attenuation;
        effectiveImpact = cleanZero(-attenuation);
      }

      incomingContributions.push({
        argumentId: edge.id,
        fromId: edge.fromId,
        toId: edge.toId,
        relation: edge.relation,
        weight: edge.weight,
        premiseStrength,
        premiseBroken,
        effectiveImpact,
      });
    }

    // Positive Foundation B_pos (Zero-Saturation Blend)
    const positiveScore =
      maxPositiveMass <= 0 || positiveMass <= 0
        ? 0
        : clamp01(
            alpha * (positiveMass / maxPositiveMass) +
              (1 - alpha) * (positiveMass / (positiveMass + halfSatK)),
          );

    requiresGate = clamp01(requiresGate);
    const defeaterFactor = clamp01(1 / (1 + defeaterBeta * defeaterMass));
    qualifierFactor = clamp01(qualifierFactor);

    const rawScore = clamp01(
      positiveScore * requiresGate * defeaterFactor * qualifierFactor,
    );

    const effectiveStrength =
      brokenRequiresEdgeCount > 0
        ? clamp01(
            collapseCap *
              Math.pow(collapseDecay, brokenRequiresEdgeCount - 1) *
              rawScore,
          )
        : rawScore;

    const effectiveConfidence = clamp100(round2(effectiveStrength * 100));
    const status = classifyClaimStatus(
      effectiveConfidence,
      brokenRequiresEdgeCount,
    );

    evaluatedClaims[claim.id] = {
      id: claim.id,
      layer: claim.layer,
      status,
      effectiveStrength,
      effectiveConfidence,
      positiveMass: cleanZero(positiveMass),
      maxPositiveMass: cleanZero(maxPositiveMass),
      positiveScore,
      requiresGate,
      defeaterMass: cleanZero(defeaterMass),
      defeaterFactor,
      qualifierFactor,
      brokenRequirementIds: [...brokenRequirementIdSet],
      brokenPremiseIds: [...brokenPremiseIdSet],
      incomingContributions,
    };
  }

  // Step 3: Evaluate Historiographical Perspectives
  const evaluatedPerspectives: Record<string, EvaluatedPerspective> = {};
  const pWeights = TMS_CONSTANTS.PERSPECTIVE_WEIGHTS;

  for (const perspective of event.perspectives) {
    let reliedSum = 0;
    let intactReliedCount = 0;
    let refutedReliedCount = 0;

    for (const evId of perspective.reliesOnEvidenceIds) {
      const evState = evaluatedEvidence[evId];
      if (evState) {
        reliedSum += evState.effectiveStrength;
        if (evState.isBroken) {
          refutedReliedCount += 1;
        } else {
          intactReliedCount += 1;
        }
      }
    }
    const meanRelied =
      perspective.reliesOnEvidenceIds.length > 0
        ? reliedSum / perspective.reliesOnEvidenceIds.length
        : 0;

    let claimsStrengthSum = 0;
    let claimsConfidenceSum = 0;
    for (const claimId of perspective.supportedClaimIds) {
      const clState = evaluatedClaims[claimId];
      if (clState) {
        claimsStrengthSum += clState.effectiveStrength;
        claimsConfidenceSum += clState.effectiveConfidence;
      }
    }
    const meanClaimStrength =
      perspective.supportedClaimIds.length > 0
        ? claimsStrengthSum / perspective.supportedClaimIds.length
        : 0;
    const avgSupportedClaimConfidence =
      perspective.supportedClaimIds.length > 0
        ? clamp100(
            round2(claimsConfidenceSum / perspective.supportedClaimIds.length),
          )
        : 0;

    let challengeSum = 0;
    let activeChallengeCount = 0;
    for (const evId of perspective.challengedByEvidenceIds) {
      const evState = evaluatedEvidence[evId];
      if (evState) {
        challengeSum += evState.effectiveStrength;
        if (!evState.isBroken) {
          activeChallengeCount += 1;
        }
      }
    }
    const meanChallenge =
      perspective.challengedByEvidenceIds.length > 0
        ? challengeSum / perspective.challengedByEvidenceIds.length
        : 0;

    const rawViability =
      (pWeights.reliedEvidence * meanRelied +
        pWeights.supportedClaims * meanClaimStrength) /
      (1 + pWeights.challengePenalty * meanChallenge);
    const viabilityScore = clamp100(round2(clamp01(rawViability) * 100));

    evaluatedPerspectives[perspective.id] = {
      id: perspective.id,
      viabilityScore,
      intactReliedCount,
      refutedReliedCount,
      activeChallengeCount,
      avgSupportedClaimConfidence,
      status: classifyPerspectiveStatus(viabilityScore),
    };
  }

  // Step 4: Summary Metrics
  const conclusionStatusCounts: ClaimStatusCounts = {
    established: 0,
    probable: 0,
    contested: 0,
    weakened: 0,
    collapsed: 0,
  };

  let totalConclusions = 0;
  let conclusionConfidenceSum = 0;

  for (const claim of event.claims) {
    if (claim.layer === 'conclusion') {
      totalConclusions += 1;
      const clState = evaluatedClaims[claim.id];
      if (clState) {
        conclusionStatusCounts[clState.status] += 1;
        conclusionConfidenceSum += clState.effectiveConfidence;
      }
    }
  }

  const avgConclusionConfidence =
    totalConclusions > 0
      ? clamp100(round2(conclusionConfidenceSum / totalConclusions))
      : 0;

  return {
    eventId: event.event.id,
    overrides: normalizedOverrides,
    evidence: evaluatedEvidence,
    claims: evaluatedClaims,
    perspectives: evaluatedPerspectives,
    summary: {
      totalEvidence: event.evidence.length,
      refutedEvidenceCount,
      overriddenEvidenceCount,
      totalClaims: event.claims.length,
      totalConclusions,
      conclusionStatusCounts,
      avgConclusionConfidence,
    },
  };
}
