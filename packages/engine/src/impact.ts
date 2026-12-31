import {
  TMS_CONSTANTS,
  type ClaimVulnerability,
  type ClaimVulnerabilityEntry,
  type EventData,
  type EvidenceBlastRadius,
  type EvidenceStatus,
  type FragilityMatrix,
  type ImpactReport,
  type ImpactTrace,
  type OverrideMap,
  type PropagationPath,
} from '@factwiki/schema';
import { evaluateEvent } from './evaluate.js';
import {
  buildGraphIndex,
  findPropagationPaths,
  findShortestNodePath,
  topologicalSortEvent,
} from './graph.js';
import {
  clamp100,
  classifyStatusChange,
  cleanZero,
  compareIds,
  round2,
} from './math.js';

/**
 * Simulate What-If evidence overrides against baseline evaluation and produce a full
 * ImpactReport with exact propagation paths, broken requirements, timeline & perspective
 * impacts, and aggregate blast-radius metrics.
 */
export function simulateOverrides(
  event: EventData,
  overrides: OverrideMap,
): ImpactReport {
  const baseline = evaluateEvent(event, {});
  const simulated = evaluateEvent(event, overrides);
  const index = buildGraphIndex(event);
  const { order } = topologicalSortEvent(event);

  const changedEvidenceIds: string[] = [];
  const weakenedEvidenceSet = new Set<string>();

  for (const ev of event.evidence) {
    const baseEv = baseline.evidence[ev.id];
    const simEv = simulated.evidence[ev.id];
    if (!baseEv || !simEv) continue;

    const strengthDiff = simEv.effectiveStrength - baseEv.effectiveStrength;
    if (
      simEv.effectiveStatus !== baseEv.effectiveStatus ||
      Math.abs(strengthDiff) > TMS_CONSTANTS.MIN_STRENGTH_EPSILON
    ) {
      changedEvidenceIds.push(ev.id);
      if (strengthDiff < -TMS_CONSTANTS.MIN_STRENGTH_EPSILON) {
        weakenedEvidenceSet.add(ev.id);
      }
    }
  }

  const changedEvidenceSet = new Set(changedEvidenceIds);
  const claimOrder = order.filter((id) => simulated.claims[id] !== undefined);

  const affectedClaims: ImpactTrace[] = [];
  const affectedClaimIdSet = new Set<string>();

  for (const claimId of claimOrder) {
    const baseCl = baseline.claims[claimId];
    const simCl = simulated.claims[claimId];
    if (!baseCl || !simCl) continue;

    const strengthDelta = cleanZero(
      simCl.effectiveStrength - baseCl.effectiveStrength,
    );
    const confidenceDelta = round2(
      simCl.effectiveConfidence - baseCl.effectiveConfidence,
    );
    const statusChange = classifyStatusChange(baseCl.status, simCl.status);

    const baseBrokenSet = new Set(baseCl.brokenRequirementIds);
    const simBrokenSet = new Set(simCl.brokenRequirementIds);

    const newlyBrokenRequirements = simCl.brokenRequirementIds.filter(
      (id) => !baseBrokenSet.has(id),
    );
    const repairedRequirements = baseCl.brokenRequirementIds.filter(
      (id) => !simBrokenSet.has(id),
    );

    const hasChange =
      Math.abs(strengthDelta) > TMS_CONSTANTS.MIN_STRENGTH_EPSILON ||
      Math.abs(confidenceDelta) >= TMS_CONSTANTS.MIN_VISIBLE_CONFIDENCE_DELTA ||
      statusChange !== 'unchanged' ||
      newlyBrokenRequirements.length > 0 ||
      repairedRequirements.length > 0;

    if (!hasChange) continue;

    const propagationPaths: PropagationPath[] = [];
    const triggerEvidenceSet = new Set<string>();

    for (const evId of changedEvidenceIds) {
      const paths = findPropagationPaths(index, evId, claimId);
      if (paths.length > 0) {
        triggerEvidenceSet.add(evId);
        propagationPaths.push(...paths);
      }
    }

    propagationPaths.sort(
      (a, b) =>
        a.argumentIds.length - b.argumentIds.length ||
        compareIds(a.sourceEvidenceId, b.sourceEvidenceId) ||
        compareIds(a.argumentIds.join(','), b.argumentIds.join(',')),
    );

    const triggerEvidenceIds = [...triggerEvidenceSet].sort(compareIds);

    // Per docs/architecture.md §3.5:
    // isReinstatement is true whenever statusChange === 'reinstated' OR
    // (confidenceDelta >= 0.01 AND at least one path from a weakened/refuted evidence has netPolarity === 'positive').
    const hasDefeaterNeutralization = propagationPaths.some(
      (p) =>
        p.netPolarity === 'positive' &&
        weakenedEvidenceSet.has(p.sourceEvidenceId),
    );
    const isReinstatement =
      statusChange === 'reinstated' ||
      (confidenceDelta >= TMS_CONSTANTS.MIN_VISIBLE_CONFIDENCE_DELTA &&
        hasDefeaterNeutralization);

    affectedClaimIdSet.add(claimId);
    affectedClaims.push({
      claimId,
      layer: simCl.layer,
      baselineStatus: baseCl.status,
      simulatedStatus: simCl.status,
      statusChange,
      isReinstatement,
      baselineStrength: baseCl.effectiveStrength,
      simulatedStrength: simCl.effectiveStrength,
      strengthDelta,
      baselineConfidence: baseCl.effectiveConfidence,
      simulatedConfidence: simCl.effectiveConfidence,
      confidenceDelta,
      newlyBrokenRequirements,
      repairedRequirements,
      propagationPaths,
      triggerEvidenceIds,
    });
  }

  const affectedConclusions = affectedClaims.filter(
    (trace) => trace.layer === 'conclusion',
  );

  const affectedTimelineIds = event.timeline
    .filter(
      (tl) =>
        tl.evidenceIds.some((evId) => changedEvidenceSet.has(evId)) ||
        tl.claimIds.some((clId) => affectedClaimIdSet.has(clId)),
    )
    .map((tl) => tl.id);

  const affectedPerspectiveIds = event.perspectives
    .filter((p) => {
      const baseP = baseline.perspectives[p.id];
      const simP = simulated.perspectives[p.id];
      if (!baseP || !simP) return false;
      return (
        Math.abs(simP.viabilityScore - baseP.viabilityScore) >=
          TMS_CONSTANTS.MIN_VISIBLE_CONFIDENCE_DELTA ||
        simP.status !== baseP.status ||
        simP.refutedReliedCount !== baseP.refutedReliedCount ||
        simP.activeChallengeCount !== baseP.activeChallengeCount
      );
    })
    .map((p) => p.id);

  let collapsedConclusions = 0;
  let downgradedConclusions = 0;
  let reinstatedOrUpgradedConclusions = 0;
  let maxDrop = 0;
  let maxGain = 0;

  for (const trace of affectedConclusions) {
    if (trace.statusChange === 'collapsed') {
      collapsedConclusions += 1;
    } else if (trace.statusChange === 'downgraded') {
      downgradedConclusions += 1;
    } else if (
      trace.statusChange === 'reinstated' ||
      trace.statusChange === 'upgraded' ||
      trace.isReinstatement
    ) {
      reinstatedOrUpgradedConclusions += 1;
    }

    if (trace.confidenceDelta < 0) {
      maxDrop = Math.max(maxDrop, -trace.confidenceDelta);
    } else if (trace.confidenceDelta > 0) {
      maxGain = Math.max(maxGain, trace.confidenceDelta);
    }
  }

  return {
    eventId: event.event.id,
    overrides: simulated.overrides,
    baseline,
    simulated,
    affectedClaims,
    affectedConclusions,
    affectedTimelineIds,
    affectedPerspectiveIds,
    metrics: {
      collapsedConclusions,
      downgradedConclusions,
      reinstatedOrUpgradedConclusions,
      totalAffectedClaims: affectedClaims.length,
      totalAffectedConclusions: affectedConclusions.length,
      maxConfidenceDrop: clamp100(round2(maxDrop)),
      maxConfidenceGain: clamp100(round2(maxGain)),
    },
  };
}

/**
 * Compute the exact blast radius of setting a single evidence node to `targetStatus` (default: 'refuted').
 */
export function computeBlastRadius(
  event: EventData,
  evidenceId: string,
  targetStatus: EvidenceStatus = 'refuted',
): EvidenceBlastRadius {
  const exists = event.evidence.some((e) => e.id === evidenceId);
  if (!exists) {
    throw new Error(
      `Evidence "${evidenceId}" does not exist in event "${event.event.id}"`,
    );
  }

  const report = simulateOverrides(event, {
    [evidenceId]: { status: targetStatus },
  });

  const affectedClaimIds = report.affectedClaims.map((t) => t.claimId);
  const affectedConclusionIds = report.affectedConclusions.map(
    (t) => t.claimId,
  );
  const collapsedConclusionIds = report.affectedConclusions
    .filter((t) => t.statusChange === 'collapsed')
    .map((t) => t.claimId);
  const downgradedConclusionIds = report.affectedConclusions
    .filter((t) => t.statusChange === 'downgraded')
    .map((t) => t.claimId);
  const reinstatedConclusionIds = report.affectedConclusions
    .filter(
      (t) =>
        t.isReinstatement ||
        t.statusChange === 'reinstated' ||
        t.statusChange === 'upgraded',
    )
    .map((t) => t.claimId);

  const totalAbsoluteDelta = round2(
    report.affectedConclusions.reduce(
      (acc, t) => acc + Math.abs(t.confidenceDelta),
      0,
    ),
  );

  const isKeystone =
    collapsedConclusionIds.length >= 1 ||
    report.metrics.maxConfidenceDrop >= TMS_CONSTANTS.KEYSTONE_DROP_THRESHOLD;

  return {
    evidenceId,
    targetStatus,
    affectedClaimIds,
    affectedConclusionIds,
    collapsedConclusionIds,
    downgradedConclusionIds,
    reinstatedConclusionIds,
    maxConfidenceDrop: report.metrics.maxConfidenceDrop,
    maxConfidenceGain: report.metrics.maxConfidenceGain,
    totalAbsoluteDelta,
    isKeystone,
    impacts: report.affectedClaims,
  };
}

/**
 * Precompute the full per-evidence blast radius and per-claim vulnerability matrix
 * along with deterministic keystone ranking across an entire event.
 */
export function computeFragilityMatrix(event: EventData): FragilityMatrix {
  const index = buildGraphIndex(event);
  const byEvidence: Record<string, EvidenceBlastRadius> = {};
  const vulnerabilityBuckets = new Map<string, ClaimVulnerabilityEntry[]>();

  for (const claim of event.claims) {
    vulnerabilityBuckets.set(claim.id, []);
  }

  for (const ev of event.evidence) {
    const blast = computeBlastRadius(event, ev.id, 'refuted');
    byEvidence[ev.id] = blast;

    for (const trace of blast.impacts) {
      const bucket = vulnerabilityBuckets.get(trace.claimId);
      if (!bucket) continue;

      const viaRequires =
        trace.newlyBrokenRequirements.length > 0 ||
        trace.propagationPaths.some((p) => p.relations.includes('requires'));

      let shortestPathLength = 1;
      if (trace.propagationPaths.length > 0) {
        shortestPathLength = Math.min(
          ...trace.propagationPaths.map((p) => p.argumentIds.length),
        );
      } else {
        const sp = findShortestNodePath(index, ev.id, trace.claimId);
        shortestPathLength = sp ? Math.max(1, sp.length - 1) : 1;
      }

      bucket.push({
        evidenceId: ev.id,
        confidenceDelta: trace.confidenceDelta,
        baselineStatus: trace.baselineStatus,
        simulatedStatus: trace.simulatedStatus,
        statusChange: trace.statusChange,
        causesCollapse: trace.statusChange === 'collapsed',
        viaRequires,
        shortestPathLength,
      });
    }
  }

  const byClaim: Record<string, ClaimVulnerability> = {};
  for (const claim of event.claims) {
    const entries = vulnerabilityBuckets.get(claim.id) ?? [];
    entries.sort((a, b) => {
      if (a.causesCollapse !== b.causesCollapse) {
        return a.causesCollapse ? -1 : 1;
      }
      if (a.confidenceDelta !== b.confidenceDelta) {
        return a.confidenceDelta - b.confidenceDelta;
      }
      if (Math.abs(a.confidenceDelta) !== Math.abs(b.confidenceDelta)) {
        return Math.abs(b.confidenceDelta) - Math.abs(a.confidenceDelta);
      }
      return compareIds(a.evidenceId, b.evidenceId);
    });

    byClaim[claim.id] = {
      claimId: claim.id,
      layer: claim.layer,
      vulnerableTo: entries,
    };
  }

  const keystoneRanking = event.evidence
    .map((e) => e.id)
    .sort((idA, idB) => {
      const a = byEvidence[idA];
      const b = byEvidence[idB];
      if (!a || !b) return compareIds(idA, idB);

      if (b.collapsedConclusionIds.length !== a.collapsedConclusionIds.length) {
        return (
          b.collapsedConclusionIds.length - a.collapsedConclusionIds.length
        );
      }
      if (b.maxConfidenceDrop !== a.maxConfidenceDrop) {
        return b.maxConfidenceDrop - a.maxConfidenceDrop;
      }
      if (b.totalAbsoluteDelta !== a.totalAbsoluteDelta) {
        return b.totalAbsoluteDelta - a.totalAbsoluteDelta;
      }
      if (b.affectedConclusionIds.length !== a.affectedConclusionIds.length) {
        return b.affectedConclusionIds.length - a.affectedConclusionIds.length;
      }
      return compareIds(idA, idB);
    });

  return {
    eventId: event.event.id,
    byEvidence,
    byClaim,
    keystoneRanking,
    mostLethalEvidenceId: keystoneRanking[0] ?? null,
  };
}
