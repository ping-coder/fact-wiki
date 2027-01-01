import { Link } from 'react-router-dom';
import { ArrowRight, Flame, Layers, MapPin, ShieldAlert } from 'lucide-react';
import type { ClaimStatus, CompiledEventSummary } from '@factwiki/schema';
import {
  CATEGORY_META,
  CLAIM_STATUS_META,
  ERA_LABELS,
  formatPct,
} from '../lib/labels';

const STATUS_ORDER: ClaimStatus[] = [
  'established',
  'probable',
  'contested',
  'weakened',
  'collapsed',
];

export function EventCard({ event }: { event: CompiledEventSummary }) {
  const totalConclusions = Math.max(1, event.counts.conclusions);

  return (
    <Link
      to={`/event/${event.id}`}
      data-testid={`event-card-${event.id}`}
      className="group archival-card rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5 hover:border-[var(--fw-border-strong)] hover:shadow-md transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#991B1B]/40"
    >
      <div className="space-y-4">
        {/* Top Metadata Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)] font-medium">
              {event.eraLabel ?? ERA_LABELS[event.era]}
            </span>
            <span
              className={`px-2 py-0.5 rounded border font-medium ${CATEGORY_META[event.category].bgClass} ${CATEGORY_META[event.category].textClass} ${CATEGORY_META[event.category].borderClass}`}
            >
              {CATEGORY_META[event.category].label}
            </span>
          </div>
          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] inline-flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            <span>{event.region}</span>
          </span>
        </div>

        {/* Title & Subtitle */}
        <div className="space-y-1.5">
          <div className="font-mono-tabular text-xs text-[#991B1B] dark:text-[#F87171] font-medium">
            {event.dateDisplay}
          </div>
          <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold text-[var(--fw-ink)] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors leading-snug">
            {event.title}
          </h2>
          <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
            {event.subtitle}
          </p>
        </div>

        {/* Core Falsifiable Question */}
        <div className="rounded-lg bg-[var(--fw-surface-alt)]/70 border-l-2 border-[#991B1B] dark:border-[#F87171] px-3.5 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--fw-ink-muted)] mb-0.5">
            核心可证伪争点
          </div>
          <p className="text-xs sm:text-sm text-[var(--fw-ink)] leading-relaxed line-clamp-2">
            {event.coreQuestion}
          </p>
        </div>

        {/* Consensus Health Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--fw-ink-muted)]">核心结论共识健康度</span>
            <span className="font-mono-tabular font-semibold text-[var(--fw-ink)]">
              均置信 {formatPct(event.avgConclusionConfidence)}
            </span>
          </div>
          <div className="h-2 w-full rounded-full overflow-hidden flex bg-[var(--fw-surface-alt)] border border-[var(--fw-border)]">
            {STATUS_ORDER.map((st) => {
              const count = event.statusBreakdown[st];
              if (count <= 0) return null;
              const pct = (count / totalConclusions) * 100;
              return (
                <div
                  key={st}
                  style={{
                    width: `${pct}%`,
                    backgroundColor: CLAIM_STATUS_META[st].barColor,
                  }}
                  title={`${CLAIM_STATUS_META[st].label}：${count} 条`}
                />
              );
            })}
          </div>
        </div>

        {/* Core Conclusions Preview */}
        <div className="space-y-1.5">
          {event.conclusionHighlights.slice(0, 3).map((cl) => {
            const meta = CLAIM_STATUS_META[cl.status];
            return (
              <div
                key={cl.id}
                className="flex items-center justify-between gap-2 text-xs py-1 border-b border-dashed border-[var(--fw-border)] last:border-none"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                    title={meta.label}
                  />
                  <span className="truncate text-[var(--fw-ink-secondary)]">
                    {cl.title}
                  </span>
                </div>
                <span
                  className={`font-mono-tabular font-medium shrink-0 ${meta.textClass}`}
                >
                  {formatPct(cl.effectiveConfidence)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Top Keystone Warning */}
        {event.topKeystone && (
          <div className="rounded-lg border border-[#F5C2C2] dark:border-[#F87171]/30 bg-[#FEF2F2]/75 dark:bg-[#991B1B]/16 px-3 py-2 text-xs flex items-start gap-2">
            <Flame className="w-3.5 h-3.5 text-[#991B1B] dark:text-[#F87171] shrink-0 mt-0.5" />
            <div className="min-w-0 leading-snug">
              <span className="font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                最致命承重论据：
              </span>
              <span className="text-[var(--fw-ink-secondary)]">
                {event.topKeystone.title}
              </span>
              <span className="font-mono-tabular ml-1.5 text-[#991B1B] dark:text-[#F87171] font-semibold">
                {event.topKeystone.collapsedConclusions > 0
                  ? `（推翻致 ${event.topKeystone.collapsedConclusions} 结论崩塌 / -${event.topKeystone.maxConfidenceDrop.toFixed(1)}%）`
                  : `（最大降幅 -${event.topKeystone.maxConfidenceDrop.toFixed(1)}%）`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Footer Counts & Action */}
      <div className="pt-3 border-t border-[var(--fw-border)] flex items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--fw-ink-muted)] font-mono-tabular">
          <span className="inline-flex items-center gap-1">
            <Layers className="w-3.5 h-3.5" />
            {event.counts.evidence} 论据 · {event.counts.conclusions} 结论
          </span>
          <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-[#FBBF24]">
            <ShieldAlert className="w-3.5 h-3.5" />
            {event.counts.keystones} 承重基石
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-medium text-[#991B1B] dark:text-[#F87171] group-hover:translate-x-0.5 transition-transform shrink-0">
          <span>进入考辨</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </Link>
  );
}
