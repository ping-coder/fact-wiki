import {
  TMS_CONSTANTS,
  type EventData,
  type ValidationIssue,
  type ValidationResult,
} from '@factwiki/schema';
import { evaluateEvent } from './evaluate.js';
import {
  buildGraphIndex,
  findReachableClaims,
  findShortestNodePath,
  topologicalSortEvent,
} from './graph.js';
import { simulateOverrides } from './impact.js';

/**
 * Enforce all graph integrity and Strict Refutation Impact invariants defined
 * in docs/architecture.md §4.
 *
 * Optionally accepts `expectedEventId` (e.g. directory name) to verify EVENT_ID_MISMATCH.
 */
export function validateGraphInvariants(
  event: EventData,
  expectedEventId?: string,
): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const addError = (
    code: ValidationIssue['code'],
    message: string,
    nodeIds: string[] = [],
    path?: string[],
  ): void => {
    errors.push({
      code,
      severity: 'error',
      message,
      nodeIds,
      ...(path !== undefined ? { path } : {}),
    });
  };

  if (expectedEventId !== undefined && event.event.id !== expectedEventId) {
    addError(
      'EVENT_ID_MISMATCH',
      `Event ID "${event.event.id}" in event.yaml does not match directory name "${expectedEventId}"`,
      [event.event.id, expectedEventId],
    );
  }

  // 1. Global ID Uniqueness across sources, evidence, claims, arguments, timeline, perspectives
  const seenIds = new Map<string, string>();
  const registerId = (id: string, kind: string): void => {
    const existing = seenIds.get(id);
    if (existing !== undefined) {
      addError(
        'DUPLICATE_ID',
        `Duplicate ID "${id}" found in ${kind} (already defined in ${existing})`,
        [id],
      );
    } else {
      seenIds.set(id, kind);
    }
  };

  for (const s of event.sources) registerId(s.id, 'sources');
  for (const e of event.evidence) registerId(e.id, 'evidence');
  for (const c of event.claims) registerId(c.id, 'claims');
  for (const a of event.arguments) registerId(a.id, 'arguments');
  for (const t of event.timeline) registerId(t.id, 'timeline');
  for (const p of event.perspectives) registerId(p.id, 'perspectives');

  const sourceIdSet = new Set(event.sources.map((s) => s.id));
  const evidenceIdSet = new Set(event.evidence.map((e) => e.id));
  const claimMap = new Map(event.claims.map((c) => [c.id, c]));

  // 2. Non-empty falsificationCriteria & evidence -> source references
  let hasStructuralRefError = false;

  for (const ev of event.evidence) {
    if (!ev.falsificationCriteria || ev.falsificationCriteria.trim().length < 5) {
      addError(
        'EMPTY_FALSIFICATION_CRITERIA',
        `Evidence "${ev.id}" must specify non-empty falsificationCriteria (min 5 chars)`,
        [ev.id],
      );
    }
    for (const srcId of ev.sourceIds) {
      if (!sourceIdSet.has(srcId)) {
        addError(
          'MISSING_REFERENCE',
          `Evidence "${ev.id}" references unknown source "${srcId}"`,
          [ev.id, srcId],
        );
      }
    }
  }

  // 3. Argument references & layered edge discipline
  let hasSelfLoop = false;

  for (const arg of event.arguments) {
    const fromIsEv = evidenceIdSet.has(arg.fromId);
    const fromClaim = claimMap.get(arg.fromId);
    const toIsEv = evidenceIdSet.has(arg.toId);
    const toClaim = claimMap.get(arg.toId);

    if (!fromIsEv && !fromClaim) {
      hasStructuralRefError = true;
      addError(
        'MISSING_REFERENCE',
        `Argument "${arg.id}" references unknown premise node "${arg.fromId}"`,
        [arg.id, arg.fromId],
      );
    }
    if (!toIsEv && !toClaim) {
      hasStructuralRefError = true;
      addError(
        'MISSING_REFERENCE',
        `Argument "${arg.id}" references unknown target node "${arg.toId}"`,
        [arg.id, arg.toId],
      );
    }

    if (arg.fromId === arg.toId && (fromIsEv || fromClaim)) {
      hasSelfLoop = true;
      addError(
        'CYCLE_DETECTED',
        `Self-loop cycle detected on node "${arg.fromId}" via argument "${arg.id}"`,
        [arg.fromId],
        [arg.fromId, arg.fromId],
      );
    }

    if (fromClaim?.layer === 'conclusion') {
      hasStructuralRefError = true;
      addError(
        'INVALID_EDGE_LAYER',
        `Argument "${arg.id}" originates from conclusion "${arg.fromId}" — conclusions cannot feed premises`,
        [arg.id, arg.fromId, arg.toId],
      );
    }
    if (toIsEv) {
      hasStructuralRefError = true;
      addError(
        'INVALID_EDGE_LAYER',
        `Argument "${arg.id}" targets evidence node "${arg.toId}" — arguments may only target sub_claims or conclusions`,
        [arg.id, arg.fromId, arg.toId],
      );
    }
  }

  // Timeline & perspective references
  for (const tl of event.timeline) {
    for (const evId of tl.evidenceIds) {
      if (!evidenceIdSet.has(evId)) {
        addError(
          'MISSING_REFERENCE',
          `Timeline entry "${tl.id}" references unknown evidence "${evId}"`,
          [tl.id, evId],
        );
      }
    }
    for (const clId of tl.claimIds) {
      if (!claimMap.has(clId)) {
        addError(
          'MISSING_REFERENCE',
          `Timeline entry "${tl.id}" references unknown claim "${clId}"`,
          [tl.id, clId],
        );
      }
    }
  }

  for (const persp of event.perspectives) {
    for (const evId of persp.reliesOnEvidenceIds) {
      if (!evidenceIdSet.has(evId)) {
        addError(
          'MISSING_REFERENCE',
          `Perspective "${persp.id}" relies on unknown evidence "${evId}"`,
          [persp.id, evId],
        );
      }
    }
    for (const evId of persp.challengedByEvidenceIds) {
      if (!evidenceIdSet.has(evId)) {
        addError(
          'MISSING_REFERENCE',
          `Perspective "${persp.id}" references unknown challenging evidence "${evId}"`,
          [persp.id, evId],
        );
      }
    }
    for (const clId of persp.supportedClaimIds) {
      if (!claimMap.has(clId)) {
        addError(
          'MISSING_REFERENCE',
          `Perspective "${persp.id}" references unknown supported claim "${clId}"`,
          [persp.id, clId],
        );
      }
    }
  }

  // 4. Strict DAG / Cycle Detection
  const { cycle } = topologicalSortEvent(event);
  if (cycle !== null && !hasSelfLoop) {
    addError(
      'CYCLE_DETECTED',
      `Directed cycle detected in epistemic graph: ${cycle.join(' -> ')}`,
      [...new Set(cycle)],
      cycle,
    );
  }

  // 5. Orphan Claims & Dead-End Evidence
  const index = buildGraphIndex(event);

  const conclusionIds = new Set(
    event.claims.filter((c) => c.layer === 'conclusion').map((c) => c.id),
  );

  // Reverse BFS from conclusions to determine every node with a directed path to >= 1 conclusion.
  const reachesConclusion = new Set<string>(conclusionIds);
  const revQueue: string[] = [...conclusionIds];
  while (revQueue.length > 0) {
    const curr = revQueue.shift();
    if (curr === undefined) break;
    const inEdges = index.incoming.get(curr) ?? [];
    for (const edge of inEdges) {
      if (!reachesConclusion.has(edge.fromId)) {
        reachesConclusion.add(edge.fromId);
        revQueue.push(edge.fromId);
      }
    }
  }

  for (const claim of event.claims) {
    const inEdges = index.incoming.get(claim.id) ?? [];
    const hasPositivePremise = inEdges.some(
      (e) => e.relation === 'requires' || e.relation === 'supports',
    );
    if (!hasPositivePremise) {
      addError(
        'ORPHAN_CLAIM',
        `Claim "${claim.id}" (${claim.layer}) has no incoming positive (requires/supports) premise`,
        [claim.id],
      );
    }

    if (claim.layer === 'sub_claim') {
      const outEdges = index.outgoing.get(claim.id) ?? [];
      if (outEdges.length === 0) {
        addError(
          'ORPHAN_CLAIM',
          `Intermediate sub_claim "${claim.id}" has no outgoing edge toward any downstream claim`,
          [claim.id],
        );
      } else if (!reachesConclusion.has(claim.id)) {
        addError(
          'ORPHAN_CLAIM',
          `Intermediate sub_claim "${claim.id}" has no directed path reaching any conclusion`,
          [claim.id],
        );
      }
    }
  }

  for (const ev of event.evidence) {
    if (!reachesConclusion.has(ev.id)) {
      addError(
        'DEAD_END_EVIDENCE',
        `Evidence "${ev.id}" has no directed path reaching any conclusion`,
        [ev.id],
      );
    }
  }

  // 6 & 7. Baseline Positive Mass & Strict Refutation Impact Invariant
  let checkedEvidenceCount = 0;
  let verifiedRefutationPairs = 0;

  if (cycle === null && !hasSelfLoop && !hasStructuralRefError) {
    const baseline = evaluateEvent(event, {});

    for (const claim of event.claims) {
      const clState = baseline.claims[claim.id];
      if (!clState || clState.positiveMass <= 0) {
        addError(
          'ZERO_POSITIVE_BASELINE',
          `Claim "${claim.id}" has zero baseline positive mass (at least one active positive premise is required)`,
          [claim.id],
        );
      }
    }

    // Strict Refutation Impact Test: refute EVERY non-refuted evidence node in turn
    // and confirm every reachable downstream claim measurably shifts confidence or status.
    for (const ev of event.evidence) {
      const baseEv = baseline.evidence[ev.id];
      if (!baseEv || ev.status === 'refuted' || baseEv.effectiveStrength <= 0) {
        continue;
      }

      checkedEvidenceCount += 1;
      const reachableClaimIds = findReachableClaims(index, ev.id);
      const report = simulateOverrides(event, {
        [ev.id]: { status: 'refuted' },
      });

      const traceByClaimId = new Map(
        report.affectedClaims.map((t) => [t.claimId, t]),
      );

      for (const claimId of reachableClaimIds) {
        const trace = traceByClaimId.get(claimId);
        const visibleImpact =
          trace !== undefined &&
          (Math.abs(trace.confidenceDelta) >=
            TMS_CONSTANTS.MIN_VISIBLE_CONFIDENCE_DELTA ||
            trace.statusChange !== 'unchanged');

        if (visibleImpact) {
          verifiedRefutationPairs += 1;
        } else {
          const sp = findShortestNodePath(index, ev.id, claimId);
          addError(
            'STRICT_IMPACT_VIOLATION',
            `Refuting evidence "${ev.id}" caused zero visible confidence/status change on reachable claim "${claimId}" (delta=${trace?.confidenceDelta ?? 0}%)`,
            [ev.id, claimId],
            sp ?? [ev.id, claimId],
          );
        }
      }
    }
  }

  return {
    eventId: event.event.id,
    valid: errors.length === 0,
    errors,
    warnings,
    checkedEvidenceCount,
    verifiedRefutationPairs,
  };
}
