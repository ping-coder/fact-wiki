import {
  TMS_CONSTANTS,
  type ArchiveSortMode,
  type ArgumentRelation,
  type ClaimStatus,
  type EventCategory,
  type EventEra,
  type EvidenceCategory,
  type EvidenceStatus,
  type FigureRole,
  type HotReasonKind,
  type PerspectiveStatus,
  type SourceTier,
  type StatusChangeKind,
  type TimelineScope,
} from '@factwiki/schema';

export const CLAIM_STATUS_META: Record<
  ClaimStatus,
  {
    label: string;
    shortLabel: string;
    english: string;
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
    barColor: string;
  }
> = {
  established: {
    label: '确凿成立',
    shortLabel: '确凿',
    english: 'Established',
    color: 'var(--fw-jade)',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/25',
    textClass: 'text-[#1E5631] dark:text-[#4ADE80]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
    dotClass: 'bg-[#1E5631] dark:bg-[#4ADE80]',
    barColor: '#1E5631',
  },
  probable: {
    label: '高度可能',
    shortLabel: '可能',
    english: 'Probable',
    color: 'var(--fw-indigo)',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
    dotClass: 'bg-[#1D4ED8] dark:bg-[#60A5FA]',
    barColor: '#1D4ED8',
  },
  contested: {
    label: '存在争议',
    shortLabel: '争议',
    english: 'Contested',
    color: 'var(--fw-ochre)',
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
    dotClass: 'bg-[#B45309] dark:bg-[#FBBF24]',
    barColor: '#B45309',
  },
  weakened: {
    label: '显著动摇',
    shortLabel: '动摇',
    english: 'Weakened',
    color: '#C2410C',
    bgClass: 'bg-[#FFF7ED] dark:bg-[#C2410C]/24',
    textClass: 'text-[#C2410C] dark:text-[#FB923C]',
    borderClass: 'border-[#FDBA74] dark:border-[#FB923C]/40',
    dotClass: 'bg-[#C2410C] dark:bg-[#FB923C]',
    barColor: '#C2410C',
  },
  collapsed: {
    label: '结论崩塌',
    shortLabel: '崩塌',
    english: 'Collapsed',
    color: 'var(--fw-cinnabar)',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/28',
    textClass: 'text-[#991B1B] dark:text-[#F87171]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/40',
    dotClass: 'bg-[#991B1B] dark:bg-[#F87171]',
    barColor: '#991B1B',
  },
};

export const EVIDENCE_STATUS_META: Record<
  EvidenceStatus,
  {
    label: string;
    english: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
    multiplier: number;
  }
> = {
  verified: {
    label: '已确证',
    english: 'Verified',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/25',
    textClass: 'text-[#1E5631] dark:text-[#4ADE80]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
    dotClass: 'bg-[#1E5631] dark:bg-[#4ADE80]',
    multiplier: TMS_CONSTANTS.STATUS_MULTIPLIER.verified,
  },
  probable: {
    label: '高度可信',
    english: 'Probable',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
    dotClass: 'bg-[#1D4ED8] dark:bg-[#60A5FA]',
    multiplier: TMS_CONSTANTS.STATUS_MULTIPLIER.probable,
  },
  contested: {
    label: '存疑争议',
    english: 'Contested',
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
    dotClass: 'bg-[#B45309] dark:bg-[#FBBF24]',
    multiplier: TMS_CONSTANTS.STATUS_MULTIPLIER.contested,
  },
  weakened: {
    label: '已被削弱',
    english: 'Weakened',
    bgClass: 'bg-[#FFF7ED] dark:bg-[#C2410C]/24',
    textClass: 'text-[#C2410C] dark:text-[#FB923C]',
    borderClass: 'border-[#FDBA74] dark:border-[#FB923C]/40',
    dotClass: 'bg-[#C2410C] dark:bg-[#FB923C]',
    multiplier: TMS_CONSTANTS.STATUS_MULTIPLIER.weakened,
  },
  refuted: {
    label: '已被推翻',
    english: 'Refuted',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/30',
    textClass: 'text-[#991B1B] dark:text-[#F87171]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/45',
    dotClass: 'bg-[#991B1B] dark:bg-[#F87171]',
    multiplier: TMS_CONSTANTS.STATUS_MULTIPLIER.refuted,
  },
};

export const RELATION_META: Record<
  ArgumentRelation,
  {
    label: string;
    english: string;
    description: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    strokeLight: string;
    strokeDark: string;
    strokeDasharray?: string;
    strokeWidth: number;
  }
> = {
  requires: {
    label: '必要前提',
    english: 'requires',
    description: '承重基石：一旦被推翻，下游结论立即强制崩塌（上限 ≤ 15%）',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/25',
    textClass: 'text-[#991B1B] dark:text-[#F87171]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/40',
    strokeLight: '#B45309',
    strokeDark: '#F59E0B',
    strokeWidth: 2.6,
  },
  supports: {
    label: '佐证支持',
    english: 'supports',
    description: '正向支撑：推翻后通过零饱和公式单调拉低结论置信度',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/25',
    textClass: 'text-[#1E5631] dark:text-[#4ADE80]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
    strokeLight: '#2E6B47',
    strokeDark: '#4ADE80',
    strokeWidth: 1.8,
  },
  contradicts: {
    label: '反证削弱',
    english: 'contradicts',
    description: '逆向反驳：削弱目标结论；若该反证被推翻，目标结论立即复权回升',
    bgClass: 'bg-[#FFF1F2] dark:bg-[#991B1B]/22',
    textClass: 'text-[#991B1B] dark:text-[#FCA5A5]',
    borderClass: 'border-[#FECDD3] dark:border-[#F87171]/35',
    strokeLight: '#991B1B',
    strokeDark: '#F87171',
    strokeDasharray: '6 4',
    strokeWidth: 2,
  },
  qualifies: {
    label: '边界限定',
    english: 'qualifies',
    description: '语境校准：界定结论适用范围，动摇时产生温和衰减',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
    strokeLight: '#1D4ED8',
    strokeDark: '#60A5FA',
    strokeDasharray: '2 4',
    strokeWidth: 1.7,
  },
};

export const ERA_LABELS: Record<EventEra, string> = {
  ancient: '先秦上古',
  classical: '古典时代',
  imperial: '帝制时期',
  early_modern: '近代早期',
  modern: '近现代',
  contemporary: '当代史',
};

export const ERA_ORDER: EventEra[] = [
  'ancient',
  'classical',
  'imperial',
  'early_modern',
  'modern',
  'contemporary',
];

export const FIGURE_ROLE_META: Record<
  FigureRole,
  {
    label: string;
    shortLabel: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
  }
> = {
  protagonist: {
    label: '传主 / 主角',
    shortLabel: '主角',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/28',
    textClass: 'text-[#991B1B] dark:text-[#FCA5A5]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/40',
  },
  key_participant: {
    label: '关键当事方',
    shortLabel: '当事方',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#93C5FD]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
  },
  mentioned: {
    label: '关联 / 史源人物',
    shortLabel: '关联',
    bgClass: 'bg-[var(--fw-surface-alt)]',
    textClass: 'text-[var(--fw-ink-secondary)]',
    borderClass: 'border-[var(--fw-border)]',
  },
};

export const TIMELINE_SCOPE_META: Record<
  TimelineScope,
  {
    label: string;
    shortLabel: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
  }
> = {
  core: {
    label: '主体史实',
    shortLabel: '主体',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/22',
    textClass: 'text-[#1E5631] dark:text-[#86EFAC]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
  },
  context: {
    label: '背景与衔接',
    shortLabel: '背景对照',
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
  },
  historiography: {
    label: '史料形成与遗产',
    shortLabel: '史料生成',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#93C5FD]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
  },
};

export const HOT_REASON_META: Record<
  HotReasonKind,
  { bgClass: string; textClass: string; borderClass: string }
> = {
  featured: {
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/28',
    textClass: 'text-[#991B1B] dark:text-[#FCA5A5]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/40',
  },
  drama: {
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/25',
    textClass: 'text-[#991B1B] dark:text-[#FCA5A5]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/35',
  },
  controversy: {
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
  },
  depth: {
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#93C5FD]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
  },
  freshness: {
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/22',
    textClass: 'text-[#1E5631] dark:text-[#86EFAC]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
  },
};

export const ARCHIVE_SORT_LABELS: Record<ArchiveSortMode, string> = {
  chronological: '按时间先后',
  latest: '最新上架',
  hot: '最热考辨',
  controversy: '争议度最高',
  evidence: '论据最厚重',
};

export function isRecentPublished(
  publishedAt: string | undefined,
  referenceGeneratedAt: string | undefined,
  windowDays = 14,
): boolean {
  if (!publishedAt || !referenceGeneratedAt) return false;
  const pubMs = Date.parse(publishedAt);
  const refMs = Date.parse(referenceGeneratedAt);
  if (!Number.isFinite(pubMs) || !Number.isFinite(refMs)) return false;
  const diffDays = (refMs - pubMs) / 86_400_000;
  return diffDays >= -1 && diffDays <= windowDays;
}

export const CATEGORY_META: Record<
  EventCategory,
  {
    label: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
  }
> = {
  political_coup: {
    label: '宫廷政变与政治史',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/22',
    textClass: 'text-[#991B1B] dark:text-[#FCA5A5]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/35',
  },
  military_campaign: {
    label: '战役与军事考证',
    bgClass: 'bg-[#FFF7ED] dark:bg-[#C2410C]/22',
    textClass: 'text-[#9A3412] dark:text-[#FDBA74]',
    borderClass: 'border-[#FDBA74] dark:border-[#FB923C]/35',
  },
  diplomatic_crisis: {
    label: '外交与冷战危机',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#93C5FD]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
  },
  archaeological_dating: {
    label: '考古断代与器物史',
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#92400E] dark:text-[#FCD34D]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
  },
  institutional_change: {
    label: '制度变迁',
    bgClass: 'bg-[#F5F2EB] dark:bg-[#2C2824]',
    textClass: 'text-[#57534E] dark:text-[#D6CFC5]',
    borderClass: 'border-[#D8CFC0] dark:border-[#575049]',
  },
  social_history: {
    label: '社会与经济史',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/22',
    textClass: 'text-[#1E5631] dark:text-[#86EFAC]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
  },
  party_history: {
    label: '党史政党',
    bgClass: 'bg-[#FFF1F2] dark:bg-[#9F1239]/24',
    textClass: 'text-[#9F1239] dark:text-[#FDA4AF]',
    borderClass: 'border-[#FECDD3] dark:border-[#FB7185]/35',
  },
  revolutionary_movement: {
    label: '革命运动',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#B91C1C]/24',
    textClass: 'text-[#B91C1C] dark:text-[#FCA5A5]',
    borderClass: 'border-[#FECACA] dark:border-[#F87171]/40',
  },
  ideological_cultural: {
    label: '思想文化',
    bgClass: 'bg-[#F5F3FF] dark:bg-[#5B21B6]/22',
    textClass: 'text-[#5B21B6] dark:text-[#C4B5FD]',
    borderClass: 'border-[#DDD6FE] dark:border-[#A78BFA]/35',
  },
  economic_policy: {
    label: '经济政策',
    bgClass: 'bg-[#F0FDFA] dark:bg-[#115E59]/24',
    textClass: 'text-[#115E59] dark:text-[#5EEAD4]',
    borderClass: 'border-[#99F6E4] dark:border-[#2DD4BF]/35',
  },
  legal_constitutional: {
    label: '法制宪政',
    bgClass: 'bg-[#EEF2FF] dark:bg-[#3730A3]/24',
    textClass: 'text-[#3730A3] dark:text-[#A5B4FC]',
    borderClass: 'border-[#C7D2FE] dark:border-[#818CF8]/35',
  },
  biographical_milestone: {
    label: '人物生平',
    bgClass: 'bg-[#FEFCE8] dark:bg-[#854D0E]/24',
    textClass: 'text-[#854D0E] dark:text-[#FDE047]',
    borderClass: 'border-[#FEF08A] dark:border-[#EAB308]/35',
  },
};

export const CATEGORY_ORDER = Object.keys(CATEGORY_META) as EventCategory[];

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  political_coup: CATEGORY_META.political_coup.label,
  military_campaign: CATEGORY_META.military_campaign.label,
  diplomatic_crisis: CATEGORY_META.diplomatic_crisis.label,
  archaeological_dating: CATEGORY_META.archaeological_dating.label,
  institutional_change: CATEGORY_META.institutional_change.label,
  social_history: CATEGORY_META.social_history.label,
  party_history: CATEGORY_META.party_history.label,
  revolutionary_movement: CATEGORY_META.revolutionary_movement.label,
  ideological_cultural: CATEGORY_META.ideological_cultural.label,
  economic_policy: CATEGORY_META.economic_policy.label,
  legal_constitutional: CATEGORY_META.legal_constitutional.label,
  biographical_milestone: CATEGORY_META.biographical_milestone.label,
};

export const SOURCE_TIER_LABELS: Record<
  SourceTier,
  { label: string; bgClass: string; textClass: string; borderClass: string }
> = {
  primary: {
    label: '一手档案/正史',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
  },
  contemporary: {
    label: '同时代记述',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/22',
    textClass: 'text-[#1E5631] dark:text-[#4ADE80]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
  },
  archaeological: {
    label: '考古发掘报告',
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
  },
  secondary: {
    label: '现代学术考证',
    bgClass: 'bg-[#F5F2EB] dark:bg-[#2C2824]',
    textClass: 'text-[#57534E] dark:text-[#C2B8AA]',
    borderClass: 'border-[#D8CFC0] dark:border-[#453F38]',
  },
  oral: {
    label: '口述与当事人回忆',
    bgClass: 'bg-[#FFF7ED] dark:bg-[#C2410C]/20',
    textClass: 'text-[#9A3412] dark:text-[#FB923C]',
    borderClass: 'border-[#FDBA74] dark:border-[#FB923C]/35',
  },
};

export const EVIDENCE_CATEGORY_LABELS: Record<EvidenceCategory, string> = {
  documentary: '文献史料',
  archaeological: '考古实证',
  quantitative: '计量与人口粮草',
  eyewitness: '亲历证言/录音',
  historiographical: '史源学批判',
};

export const PERSPECTIVE_STATUS_META: Record<
  PerspectiveStatus,
  {
    label: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
  }
> = {
  dominant: {
    label: '学界主导',
    bgClass: 'bg-[#F0F7F2] dark:bg-[#1E5631]/25',
    textClass: 'text-[#1E5631] dark:text-[#4ADE80]',
    borderClass: 'border-[#B8DCC3] dark:border-[#4ADE80]/35',
  },
  viable: {
    label: '论证可成立',
    bgClass: 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/22',
    textClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    borderClass: 'border-[#BFDBFE] dark:border-[#60A5FA]/35',
  },
  pressured: {
    label: '承受压力',
    bgClass: 'bg-[#FFFBEB] dark:bg-[#B45309]/22',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
    borderClass: 'border-[#F4D58D] dark:border-[#FBBF24]/35',
  },
  undermined: {
    label: '根基动摇',
    bgClass: 'bg-[#FEF2F2] dark:bg-[#991B1B]/28',
    textClass: 'text-[#991B1B] dark:text-[#F87171]',
    borderClass: 'border-[#F5C2C2] dark:border-[#F87171]/40',
  },
};

export const STATUS_CHANGE_LABELS: Record<
  StatusChangeKind,
  { label: string; toneClass: string }
> = {
  collapsed: {
    label: '崩塌',
    toneClass: 'text-[#991B1B] dark:text-[#F87171] bg-[#FEF2F2] dark:bg-[#991B1B]/28 border-[#F5C2C2] dark:border-[#F87171]/40',
  },
  downgraded: {
    label: '动摇降级',
    toneClass: 'text-[#B45309] dark:text-[#FBBF24] bg-[#FFFBEB] dark:bg-[#B45309]/22 border-[#F4D58D] dark:border-[#FBBF24]/35',
  },
  unchanged: {
    label: '置信变动',
    toneClass: 'text-[#57534E] dark:text-[#C2B8AA] bg-[#F3EDE2] dark:bg-[#2C2824] border-[#D4C9B8] dark:border-[#453F38]',
  },
  upgraded: {
    label: '置信提升',
    toneClass: 'text-[#1E5631] dark:text-[#4ADE80] bg-[#F0F7F2] dark:bg-[#1E5631]/25 border-[#B8DCC3] dark:border-[#4ADE80]/35',
  },
  reinstated: {
    label: '反转复权',
    toneClass: 'text-[#1E5631] dark:text-[#4ADE80] bg-[#F0F7F2] dark:bg-[#1E5631]/28 border-[#B8DCC3] dark:border-[#4ADE80]/45',
  },
};

export function formatPct(value: number): string {
  return `${value.toFixed(1)}%`;
}

export function formatSignedDelta(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(1)}%`;
}

export function getEventGitHubUrl(eventId: string): string {
  return `${TMS_CONSTANTS.REPO_URL}/tree/main/data/events/${eventId}`;
}

export function getChallengeIssueUrl(eventTitle: string, evidenceTitle?: string): string {
  const title = evidenceTitle
    ? `[质疑论据] ${eventTitle} — ${evidenceTitle}`
    : `[质疑论据] ${eventTitle}`;
  return `${TMS_CONSTANTS.REPO_URL}/issues/new?template=challenge-evidence.yml&title=${encodeURIComponent(title)}`;
}
