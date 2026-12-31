import {
  TMS_CONSTANTS,
  type ClaimStatus,
  type EvidenceStatus,
  type PerspectiveStatus,
  type StatusChangeKind,
} from '@factwiki/schema';

/**
 * Round a floating-point number to 2 decimal places, normalizing -0 to 0.
 */
export function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Normalize negative zero to positive zero.
 */
export function cleanZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) === 0 ? 0 : value;
}

/**
 * Clamp a number strictly to [0, 1].
 */
export function clamp01(value: number): number {
  if (Number.isNaN(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Clamp a percentage strictly to [0, 100].
 */
export function clamp100(value: number): number {
  if (Number.isNaN(value) || value <= 0) return 0;
  if (value >= 100) return 100;
  return value;
}

/**
 * Compute exact evidence effective strength s(e) in [0, 1] from status and baseConfidence (0..100).
 */
export function computeEvidenceStrength(
  status: EvidenceStatus,
  baseConfidence: number,
): number {
  const multiplier = TMS_CONSTANTS.STATUS_MULTIPLIER[status];
  return clamp01(multiplier * (clamp100(baseConfidence) / 100));
}

/**
 * Classify a claim's epistemic status from rounded percentage confidence (0..100)
 * and count of broken `requires` premises k.
 */
export function classifyClaimStatus(
  effectiveConfidence: number,
  brokenRequiresCount: number,
): ClaimStatus {
  if (brokenRequiresCount > 0) {
    return 'collapsed';
  }
  const t = TMS_CONSTANTS.CLAIM_STATUS_THRESHOLDS;
  if (effectiveConfidence >= t.established) return 'established';
  if (effectiveConfidence >= t.probable) return 'probable';
  if (effectiveConfidence >= t.contested) return 'contested';
  if (effectiveConfidence >= t.weakened) return 'weakened';
  return 'collapsed';
}

/**
 * Classify the directional epistemic transition between baseline and simulated ClaimStatus.
 */
export function classifyStatusChange(
  baseline: ClaimStatus,
  simulated: ClaimStatus,
): StatusChangeKind {
  if (baseline === simulated) return 'unchanged';
  if (baseline !== 'collapsed' && simulated === 'collapsed') return 'collapsed';
  if (baseline === 'collapsed' && simulated !== 'collapsed') return 'reinstated';
  const baseRank = TMS_CONSTANTS.CLAIM_STATUS_RANK[baseline];
  const simRank = TMS_CONSTANTS.CLAIM_STATUS_RANK[simulated];
  return simRank < baseRank ? 'downgraded' : 'upgraded';
}

/**
 * Classify historiographical perspective viability status from score (0..100).
 */
export function classifyPerspectiveStatus(
  viabilityScore: number,
): PerspectiveStatus {
  const t = TMS_CONSTANTS.PERSPECTIVE_STATUS_THRESHOLDS;
  if (viabilityScore >= t.dominant) return 'dominant';
  if (viabilityScore >= t.viable) return 'viable';
  if (viabilityScore >= t.pressured) return 'pressured';
  return 'undermined';
}

/**
 * Deterministic locale-independent lexicographical comparator.
 */
export function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
