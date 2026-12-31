import type {
  ArgumentRelation,
  ClaimStatus,
  EvidenceStatus,
  PerspectiveStatus,
  SourceTier,
} from '@factwiki/schema';
import {
  CLAIM_STATUS_META,
  EVIDENCE_STATUS_META,
  PERSPECTIVE_STATUS_META,
  RELATION_META,
  SOURCE_TIER_LABELS,
  formatPct,
  formatSignedDelta,
} from '../lib/labels';

export function ClaimStatusBadge({
  status,
  size = 'sm',
}: {
  status: ClaimStatus;
  size?: 'xs' | 'sm';
}) {
  const meta = CLAIM_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
    </span>
  );
}

export function EvidenceStatusBadge({
  status,
  overridden = false,
  size = 'sm',
}: {
  status: EvidenceStatus;
  overridden?: boolean;
  size?: 'xs' | 'sm';
}) {
  const meta = EVIDENCE_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
      {overridden && (
        <span className="font-mono-tabular text-[10px] opacity-85 border-l border-current/30 pl-1">
          沙盒假设
        </span>
      )}
    </span>
  );
}

export function RelationBadge({
  relation,
  weight,
  broken = false,
}: {
  relation: ArgumentRelation;
  weight?: number;
  broken?: boolean;
}) {
  const meta = RELATION_META[relation];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium border whitespace-nowrap ${
        broken
          ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#F87171] border-[#F5C2C2] dark:border-[#F87171]/50'
          : `${meta.bgClass} ${meta.textClass} ${meta.borderClass}`
      }`}
    >
      <span>{meta.label}</span>
      <span className="font-mono-tabular opacity-75 text-[10px]">{meta.english}</span>
      {weight !== undefined && (
        <span className="font-mono-tabular opacity-75 text-[10px]">
          · {weight.toFixed(2)}
        </span>
      )}
      {broken && <span className="font-bold">✕断裂</span>}
    </span>
  );
}

export function SourceTierBadge({ tier }: { tier: SourceTier }) {
  const meta = SOURCE_TIER_LABELS[tier];
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium border whitespace-nowrap ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
    >
      {meta.label}
    </span>
  );
}

export function PerspectiveStatusBadge({ status }: { status: PerspectiveStatus }) {
  const meta = PERSPECTIVE_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border whitespace-nowrap ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
    >
      {meta.label}
    </span>
  );
}

export function ConfidenceMeter({
  value,
  baselineValue,
  status,
  showDelta = true,
  compact = false,
}: {
  value: number;
  baselineValue?: number;
  status: ClaimStatus;
  showDelta?: boolean;
  compact?: boolean;
}) {
  const meta = CLAIM_STATUS_META[status];
  const clamped = Math.max(0, Math.min(100, value));
  const hasDelta =
    baselineValue !== undefined && Math.abs(value - baselineValue) >= 0.05;
  const delta = baselineValue !== undefined ? value - baselineValue : 0;

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <div className="flex items-baseline gap-2">
          <span
            className={`font-mono-tabular font-semibold ${
              compact ? 'text-sm' : 'text-lg'
            } ${meta.textClass}`}
          >
            {formatPct(clamped)}
          </span>
          {showDelta && hasDelta && baselineValue !== undefined && (
            <span className="inline-flex items-center gap-1 font-mono-tabular text-xs">
              <span className="text-[var(--fw-ink-muted)] line-through">
                {formatPct(baselineValue)}
              </span>
              <span
                className={`px-1.5 py-0.2 rounded font-semibold ${
                  delta < 0
                    ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#F87171]'
                    : 'bg-[#F0F7F2] dark:bg-[#1E5631]/30 text-[#1E5631] dark:text-[#4ADE80]'
                }`}
              >
                {formatSignedDelta(delta)}
              </span>
            </span>
          )}
        </div>
        {!compact && (
          <span className="text-[11px] font-mono-tabular text-[var(--fw-ink-muted)]">
            TMS 实时置信度
          </span>
        )}
      </div>

      {/* Bar track with optional baseline ghost marker */}
      <div className="relative h-2 w-full rounded-full bg-[var(--fw-surface-alt)] overflow-hidden border border-[var(--fw-border)]">
        {/* Baseline ghost range when confidence dropped */}
        {hasDelta && baselineValue !== undefined && baselineValue > clamped && (
          <div
            className="absolute inset-y-0 left-0 bg-[#991B1B]/18 dark:bg-[#F87171]/20 transition-all duration-300"
            style={{ width: `${Math.min(100, baselineValue)}%` }}
          />
        )}
        {/* Current confidence fill */}
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out"
          style={{
            width: `${clamped}%`,
            backgroundColor: meta.barColor,
          }}
        />
        {/* Baseline vertical tick marker */}
        {hasDelta && baselineValue !== undefined && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[var(--fw-ink)]/70"
            style={{ left: `${Math.min(99.5, Math.max(0.5, baselineValue))}%` }}
            title={`原始基准置信度：${formatPct(baselineValue)}`}
          />
        )}
      </div>
    </div>
  );
}
