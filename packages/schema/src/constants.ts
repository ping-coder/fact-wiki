/**
 * Single Source of Truth for FactWiki Epistemic Truth Maintenance System (TMS)
 * constants, propagation parameters, status multipliers, and repository metadata.
 *
 * Every parameter here corresponds verbatim to `docs/architecture.md`.
 */

export const EVENT_YAML_FILES = [
  'event.yaml',
  'sources.yaml',
  'evidence.yaml',
  'claims.yaml',
  'arguments.yaml',
  'timeline.yaml',
  'perspectives.yaml',
] as const;

export type EventYamlFileName = (typeof EVENT_YAML_FILES)[number];

/**
 * Ascending lexicographical order of the 7 canonical event YAML files used for
 * deterministic `contentSha256` digest calculation across public and private repos.
 */
export const SORTED_EVENT_YAML_FILES = [
  'arguments.yaml',
  'claims.yaml',
  'event.yaml',
  'evidence.yaml',
  'perspectives.yaml',
  'sources.yaml',
  'timeline.yaml',
] as const satisfies readonly EventYamlFileName[];

export const PUBLISHED_MANIFEST_SCHEMA_VERSION = '1.0.0' as const;

export const SITE_INDEX_SCHEMA_VERSION = '1.1.0' as const;
export const CHRONICLE_SCHEMA_VERSION = '1.0.0' as const;
export const FIGURES_REGISTRY_SCHEMA_VERSION = '1.0.0' as const;
export const CURATION_CONFIG_SCHEMA_VERSION = '1.0.0' as const;

export const DEFAULT_FIGURES_REL_PATH = 'data/figures.yaml' as const;
export const DEFAULT_CURATION_REL_PATH = 'data/curation.yaml' as const;

export const TMS_CONSTANTS = {
  SCHEMA_VERSION: '1.0.0',
  REPO_URL: 'https://github.com/ping-coder/fact-wiki',
  PAGES_URL: 'https://ping-coder.github.io/fact-wiki/',

  /**
   * Status multipliers m(status) applied to evidence baseConfidence / 100.
   */
  STATUS_MULTIPLIER: {
    verified: 1.0,
    probable: 0.85,
    contested: 0.55,
    weakened: 0.3,
    refuted: 0.0,
  },

  /**
   * Strict epistemic ordering for ClaimStatus transitions.
   */
  CLAIM_STATUS_RANK: {
    collapsed: 0,
    weakened: 1,
    contested: 2,
    probable: 3,
    established: 4,
  },

  /**
   * Lower-inclusive percentage thresholds (0..100) for claim status bands
   * when zero `requires` premises are broken.
   */
  CLAIM_STATUS_THRESHOLDS: {
    established: 80,
    probable: 60,
    contested: 40,
    weakened: 20,
  },

  /**
   * Positive mass blend:
   * B_pos = alpha * (M_+ / W_+) + (1 - alpha) * (M_+ / (M_+ + K))
   */
  POSITIVE_RELATIVE_ALPHA: 0.6,
  POSITIVE_HALF_SATURATION_K: 0.4,

  /**
   * Smooth multiplicative penalty for intact `requires` edges with a strict
   * floor >= max(COLLAPSE_CAP, COLLAPSE_ADDITIONAL_DECAY) so breaking ANY
   * `requires` edge unconditionally decreases score for all s in (0, 1], w, k:
   * g_intact(a) = REQUIRES_INTACT_FLOOR + (1 - REQUIRES_INTACT_FLOOR) * s(u_a)^(REQUIRES_DEGRADATION_EXPONENT * w_a)
   * G_req = prod_{a in R_intact} g_intact(a)
   */
  REQUIRES_INTACT_FLOOR: 0.25,
  REQUIRES_DEGRADATION_EXPONENT: 0.8,

  /**
   * Collapse ceiling when k >= 1 `requires` premises are broken:
   * score = COLLAPSE_CAP * (COLLAPSE_ADDITIONAL_DECAY ^ (k - 1)) * rawScore
   * Invariant: REQUIRES_INTACT_FLOOR >= max(COLLAPSE_CAP, COLLAPSE_ADDITIONAL_DECAY)
   */
  COLLAPSE_CAP: 0.15,
  COLLAPSE_ADDITIONAL_DECAY: 0.25,

  /**
   * Defeater attenuation for `contradicts` edges:
   * F_defeat = 1 / (1 + DEFEATER_BETA * M_-)
   */
  DEFEATER_BETA: 0.85,

  /**
   * Mild attenuation for degraded/refuted `qualifies` edges:
   * F_qual = prod_{a in Q} (1 - QUALIFIER_LAMBDA * w_a * (1 - s(u_a)))
   */
  QUALIFIER_LAMBDA: 0.12,

  /**
   * Keystone evidence threshold: refuting an evidence node makes it a keystone
   * if it collapses >= 1 conclusion OR causes >= 15.0 percentage-point drop
   * on at least one conclusion.
   */
  KEYSTONE_DROP_THRESHOLD: 15,

  /**
   * Minimum visible percentage-point change required by the Strict Refutation
   * Impact Invariant (0.01 percentage points).
   */
  MIN_VISIBLE_CONFIDENCE_DELTA: 0.01,

  /**
   * Minimum raw float64 strength delta treated as non-zero.
   */
  MIN_STRENGTH_EPSILON: 1e-9,

  /**
   * Historiographical perspective viability formula weights & status bands.
   */
  PERSPECTIVE_WEIGHTS: {
    reliedEvidence: 0.45,
    supportedClaims: 0.55,
    challengePenalty: 0.35,
  },
  PERSPECTIVE_STATUS_THRESHOLDS: {
    dominant: 72,
    viable: 50,
    pressured: 28,
  },
} as const;
