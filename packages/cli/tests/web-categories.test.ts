import { describe, expect, it } from 'vitest';
import {
  EventCategorySchema,
  FigureRoleSchema,
  HotReasonKindSchema,
  TimelineScopeSchema,
  formatFigureAgeForYear,
  getCenturyBucket,
  getDecadeBucket,
  parseYearSlug,
} from '@factwiki/schema';
import {
  ARCHIVE_SORT_LABELS,
  CATEGORY_LABELS,
  CATEGORY_META,
  CATEGORY_ORDER,
  FIGURE_ROLE_META,
  HOT_REASON_META,
  TIMELINE_SCOPE_META,
  isRecentPublished,
} from '../../../apps/web/src/lib/labels.js';

describe('@factwiki/web category mappings', () => {
  it('covers all 12 schema EventCategory enum values with non-empty Chinese labels and badge styles', () => {
    const schemaCategories = EventCategorySchema.options;
    expect(schemaCategories).toHaveLength(12);

    expect([...CATEGORY_ORDER].sort()).toEqual([...schemaCategories].sort());
    expect(Object.keys(CATEGORY_LABELS).sort()).toEqual(
      [...schemaCategories].sort(),
    );
    expect(Object.keys(CATEGORY_META).sort()).toEqual(
      [...schemaCategories].sort(),
    );

    const expectedNewLabels = {
      party_history: '党史政党',
      revolutionary_movement: '革命运动',
      ideological_cultural: '思想文化',
      economic_policy: '经济政策',
      legal_constitutional: '法制宪政',
      biographical_milestone: '人物生平',
    } as const;

    for (const [key, label] of Object.entries(expectedNewLabels)) {
      expect(CATEGORY_LABELS[key as keyof typeof CATEGORY_LABELS]).toBe(label);
      expect(CATEGORY_META[key as keyof typeof CATEGORY_META].label).toBe(label);
    }

    for (const cat of schemaCategories) {
      const meta = CATEGORY_META[cat];
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(meta.bgClass.trim().length).toBeGreaterThan(0);
      expect(meta.textClass.trim().length).toBeGreaterThan(0);
      expect(meta.borderClass.trim().length).toBeGreaterThan(0);
    }
  });

  it('covers FigureRole, TimelineScope, HotReasonKind, archive sort labels, and pure archive helper functions', () => {
    expect(Object.keys(FIGURE_ROLE_META).sort()).toEqual(
      [...FigureRoleSchema.options].sort(),
    );
    expect(Object.keys(TIMELINE_SCOPE_META).sort()).toEqual(
      [...TimelineScopeSchema.options].sort(),
    );
    expect(Object.keys(HOT_REASON_META).sort()).toEqual(
      [...HotReasonKindSchema.options].sort(),
    );
    expect(Object.keys(ARCHIVE_SORT_LABELS).sort()).toEqual([
      'chronological',
      'controversy',
      'evidence',
      'hot',
      'latest',
    ]);

    expect(parseYearSlug('260bce')).toEqual({
      valid: true,
      year: -260,
      canonicalSlug: '-260',
      needsRedirect: true,
    });
    expect(parseYearSlug('0').valid).toBe(false);
    expect(formatFigureAgeForYear(1893, 1976, 1906)).toBe('12–13 岁');
    expect(getDecadeBucket(1906).label).toBe('1900s');
    expect(getCenturyBucket(-260).label).toBe('公元前3世纪');
    expect(
      isRecentPublished('2027-01-01T00:00:00.000Z', '2027-01-02T00:00:00.000Z'),
    ).toBe(true);
    expect(
      isRecentPublished('2026-11-01T00:00:00.000Z', '2027-01-02T00:00:00.000Z'),
    ).toBe(false);
  });
});
