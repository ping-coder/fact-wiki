import { describe, expect, it } from 'vitest';
import { EventCategorySchema } from '@factwiki/schema';
import {
  CATEGORY_LABELS,
  CATEGORY_META,
  CATEGORY_ORDER,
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
});
