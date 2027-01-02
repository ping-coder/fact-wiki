import type {
  CompiledEventSummary,
  EventFigureRef,
  FigureRole,
  TimelineScope,
} from './types.js';

export function compareLex(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export const FIGURE_ROLE_RANK: Record<FigureRole, number> = {
  protagonist: 0,
  key_participant: 1,
  mentioned: 2,
};

export function sortEventFigureRefs(
  figures: readonly EventFigureRef[],
): EventFigureRef[] {
  return [...figures].sort(
    (a, b) =>
      FIGURE_ROLE_RANK[a.role] - FIGURE_ROLE_RANK[b.role] ||
      compareLex(a.id, b.id),
  );
}

/**
 * Deterministic parser for calendar year prefix in `timeline.yaml` `sortKey`.
 * Supports positive and negative (BCE) integers, rejects year 0.
 * Examples: "-0260-09-01" -> -260, "0079-08-24" -> 79, "1906-12-04-01" -> 1906.
 */
export function parseTimelineSortKeyYear(sortKey: string): number | null {
  const m = sortKey.trim().match(/^(-?)(\d{1,6})(?=$|[-/T\s.])/);
  if (!m) return null;
  const year = m[1] === '-' ? -Number(m[2]) : Number(m[2]);
  if (!Number.isSafeInteger(year) || year === 0) return null;
  return year;
}

export const HISTORIOGRAPHY_PHASE_REGEX =
  /(史料生成|史料形成|遗产与边界|文保登录|后世史料|史源学|遗产|文保|史料|historiograph|heritage)/i;

/**
 * Deterministically infer a timeline entry's scope when `entry.scope` is omitted.
 */
export function inferTimelineScope(
  entry: { scope?: TimelineScope; phase: string },
  resolvedYear: number,
  eventSpan: { startYear: number; endYear?: number },
): TimelineScope {
  if (entry.scope !== undefined) return entry.scope;
  if (HISTORIOGRAPHY_PHASE_REGEX.test(entry.phase.trim())) {
    return 'historiography';
  }
  const endYear = eventSpan.endYear ?? eventSpan.startYear;
  if (resolvedYear >= eventSpan.startYear && resolvedYear <= endYear) {
    return 'core';
  }
  return 'context';
}

export interface ChronicleSortable {
  year?: number | null;
  sortKey: string;
  eventId?: string;
  entryId?: string;
  id?: string;
}

const LEADING_YEAR_PREFIX_RE = /^-?\d{1,6}[-/T\s.]?/;

/**
 * Chronological comparator for timeline/chronicle entries that handles BCE
 * negative years accurately (avoiding ASCII reversal of "-0500" vs "-0260").
 */
export function compareChronicleSortKeys(
  a: ChronicleSortable,
  b: ChronicleSortable,
): number {
  const yearA = a.year ?? parseTimelineSortKeyYear(a.sortKey);
  const yearB = b.year ?? parseTimelineSortKeyYear(b.sortKey);

  if (yearA !== null && yearB !== null && yearA !== yearB) {
    return yearA - yearB;
  }
  if (yearA !== null && yearB === null) return -1;
  if (yearA === null && yearB !== null) return 1;

  const remA = a.sortKey.trim().replace(LEADING_YEAR_PREFIX_RE, '');
  const remB = b.sortKey.trim().replace(LEADING_YEAR_PREFIX_RE, '');
  const remCmp = compareLex(remA, remB);
  if (remCmp !== 0) return remCmp;

  const evCmp = compareLex(a.eventId ?? '', b.eventId ?? '');
  if (evCmp !== 0) return evCmp;

  return compareLex(a.entryId ?? a.id ?? '', b.entryId ?? b.id ?? '');
}

export type ArchiveSortMode =
  | 'chronological'
  | 'latest'
  | 'hot'
  | 'controversy'
  | 'evidence';

function comparePublishedAtDesc(
  a: string | undefined,
  b: string | undefined,
): number {
  if (a && !b) return -1;
  if (!a && b) return 1;
  if (a && b) {
    const msA = Date.parse(a);
    const msB = Date.parse(b);
    if (!Number.isNaN(msA) && !Number.isNaN(msB) && msA !== msB) {
      return msB - msA;
    }
    const lex = compareLex(b, a);
    if (lex !== 0) return lex;
  }
  return 0;
}

/**
 * Deterministic site-wide event summary sorter across all 5 archive sort modes.
 */
export function sortEventSummaries(
  events: readonly CompiledEventSummary[],
  mode: ArchiveSortMode,
): CompiledEventSummary[] {
  const copy = [...events];
  switch (mode) {
    case 'chronological':
      return copy.sort(
        (a, b) =>
          a.startYear - b.startYear ||
          (a.endYear ?? a.startYear) - (b.endYear ?? b.startYear) ||
          compareLex(a.id, b.id),
      );
    case 'latest':
      return copy.sort(
        (a, b) =>
          (b.isPreviewDraft ? 1 : 0) - (a.isPreviewDraft ? 1 : 0) ||
          comparePublishedAtDesc(a.publishedAt, b.publishedAt) ||
          compareLex(b.lastUpdated, a.lastUpdated) ||
          b.startYear - a.startYear ||
          compareLex(a.id, b.id),
      );
    case 'hot':
      return copy.sort(
        (a, b) =>
          (a.featuredRank ?? Infinity) - (b.featuredRank ?? Infinity) ||
          b.hotnessScore - a.hotnessScore ||
          (b.topKeystone?.maxConfidenceDrop ?? 0) -
            (a.topKeystone?.maxConfidenceDrop ?? 0) ||
          compareLex(a.id, b.id),
      );
    case 'controversy':
      return copy.sort(
        (a, b) =>
          b.hotnessBreakdown.controversy - a.hotnessBreakdown.controversy ||
          b.hotnessScore - a.hotnessScore ||
          compareLex(a.id, b.id),
      );
    case 'evidence':
      return copy.sort(
        (a, b) =>
          b.counts.evidence - a.counts.evidence ||
          b.counts.sources - a.counts.sources ||
          compareLex(a.id, b.id),
      );
  }
}

export interface HomeShowcasePartition {
  mode: 'empty' | 'compact_split' | 'full';
  hot: CompiledEventSummary[];
  latest: CompiledEventSummary[];
}

/**
 * Partition events for the HomePage showcase sections:
 * - N === 0: empty state
 * - 1 <= N <= 5: deduplicated split (hot ∩ latest = ∅)
 * - N >= 6: full independent latest & hot sections (slot 3 for 6-7, slot 4 for >= 8),
 *   prioritizing featured entries then non-overlapping hot entries.
 */
export function partitionHomeShowcase(
  events: readonly CompiledEventSummary[],
): HomeShowcasePartition {
  const n = events.length;
  if (n === 0) {
    return { mode: 'empty', hot: [], latest: [] };
  }

  const hotSorted = sortEventSummaries(events, 'hot');
  const latestSorted = sortEventSummaries(events, 'latest');

  if (n <= 5) {
    const hotCount = Math.min(2, Math.ceil(n / 2));
    const hot = hotSorted.slice(0, hotCount);
    const hotIds = new Set(hot.map((e) => e.id));
    const latest = latestSorted.filter((e) => !hotIds.has(e.id));
    return { mode: 'compact_split', hot, latest };
  }

  const slot = n >= 8 ? 4 : 3;
  const latest = latestSorted.slice(0, slot);
  const latestIds = new Set(latest.map((e) => e.id));

  const hot: CompiledEventSummary[] = [];
  const chosenHotIds = new Set<string>();

  const pushHot = (ev: CompiledEventSummary): void => {
    if (hot.length >= slot || chosenHotIds.has(ev.id)) return;
    hot.push(ev);
    chosenHotIds.add(ev.id);
  };

  for (const ev of hotSorted) {
    if (ev.featured) pushHot(ev);
  }
  for (const ev of hotSorted) {
    if (!latestIds.has(ev.id)) pushHot(ev);
  }
  for (const ev of hotSorted) {
    pushHot(ev);
  }

  return { mode: 'full', latest, hot };
}

export type YearSlugParseResult =
  | {
      valid: true;
      year: number;
      canonicalSlug: string;
      needsRedirect: boolean;
    }
  | {
      valid: false;
      year: null;
      canonicalSlug: null;
      needsRedirect: false;
    };

/**
 * Parse and normalize URL year slugs for `#/archive/chronicle/:year`.
 * Canonical slugs are signed non-zero integers without leading zeros: "1906", "79", "-260".
 * Accepts aliases like "260bce", "0260BCE", "-0260", "79ce", "79ad", "+79", "0079".
 */
export function parseYearSlug(raw: string): YearSlugParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, year: null, canonicalSlug: null, needsRedirect: false };
  }

  let year: number | null = null;

  const bceMatch = trimmed.match(/^(\d{1,6})\s*(?:bce|bc)$/i);
  if (bceMatch) {
    const magnitude = Number(bceMatch[1]);
    if (Number.isSafeInteger(magnitude) && magnitude > 0) {
      year = -magnitude;
    }
  } else {
    const ceMatch = trimmed.match(/^(\d{1,6})\s*(?:ce|ad)$/i);
    if (ceMatch) {
      const magnitude = Number(ceMatch[1]);
      if (Number.isSafeInteger(magnitude) && magnitude > 0) {
        year = magnitude;
      }
    } else {
      const intMatch = trimmed.match(/^([+-]?)(\d{1,6})$/);
      if (intMatch) {
        const magnitude = Number(intMatch[2]);
        if (Number.isSafeInteger(magnitude) && magnitude > 0) {
          year = intMatch[1] === '-' ? -magnitude : magnitude;
        }
      }
    }
  }

  if (year === null || year === 0 || !Number.isSafeInteger(year)) {
    return { valid: false, year: null, canonicalSlug: null, needsRedirect: false };
  }

  const canonicalSlug = String(year);
  return {
    valid: true,
    year,
    canonicalSlug,
    needsRedirect: raw !== canonicalSlug,
  };
}

/**
 * Format a historical figure's full-year (周岁) age range for a given calendar year.
 * Accounts for the absence of year 0 between 1 BCE (-1) and 1 CE (1).
 */
export function formatFigureAgeForYear(
  birthYear: number | undefined,
  deathYear: number | undefined,
  year: number,
): string | null {
  if (birthYear === undefined) return null;
  if (year < birthYear) return '生前';
  if (deathYear !== undefined && year > deathYear) return '身后';
  if (year === birthYear) return '0 岁';

  const diff =
    birthYear < 0 && year > 0 ? year - birthYear - 1 : year - birthYear;
  if (diff <= 0) return '0 岁';
  return `${diff - 1}–${diff} 岁`;
}

export interface DecadeBucket {
  key: string;
  label: string;
  startYear: number;
  endYear: number;
}

/**
 * Group a non-zero calendar year into its decade bucket (chronologically sortable by startYear).
 */
export function getDecadeBucket(year: number): DecadeBucket {
  if (year < 0) {
    const abs = Math.abs(year);
    const decadeBase = Math.floor(abs / 10) * 10;
    if (decadeBase === 0) {
      return {
        key: '-0s',
        label: '公元前 9–1 年',
        startYear: -9,
        endYear: -1,
      };
    }
    return {
      key: `-${decadeBase}s`,
      label: `前${decadeBase}s`,
      startYear: -(decadeBase + 9),
      endYear: -decadeBase,
    };
  }

  const start = Math.floor(year / 10) * 10;
  if (start === 0) {
    return {
      key: '0s',
      label: '公元 1–9 年',
      startYear: 1,
      endYear: 9,
    };
  }
  return {
    key: `${start}s`,
    label: `${start}s`,
    startYear: start,
    endYear: start + 9,
  };
}

export interface CenturyBucket {
  key: string;
  label: string;
  century: number;
  startYear: number;
  endYear: number;
}

/**
 * Group a non-zero calendar year into its century bucket (chronologically sortable by startYear).
 */
export function getCenturyBucket(year: number): CenturyBucket {
  if (year < 0) {
    const c = Math.ceil(Math.abs(year) / 100);
    return {
      key: `bce-c${c}`,
      label: `公元前${c}世纪`,
      century: -c,
      startYear: -c * 100,
      endYear: -(c - 1) * 100 - 1,
    };
  }

  const c = Math.max(1, Math.ceil(year / 100));
  return {
    key: `c${c}`,
    label: `${c}世纪`,
    century: c,
    startYear: (c - 1) * 100 + 1,
    endYear: c * 100,
  };
}

export function formatYearDisplay(year: number): string {
  return year < 0 ? `公元前 ${Math.abs(year)} 年` : `${year} 年`;
}

export function formatYearShort(year: number): string {
  return year < 0 ? `前${Math.abs(year)}` : `${year}`;
}
