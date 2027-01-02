import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Flame,
  Layers,
  MapPin,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import type { ClaimStatus, CompiledEventSummary } from '@factwiki/schema';
import { PreviewDraftBadge } from '@preview-controls';
import {
  CATEGORY_META,
  CLAIM_STATUS_META,
  ERA_LABELS,
  HOT_REASON_META,
  formatPct,
  isRecentPublished,
} from '../lib/labels';

const STATUS_ORDER: ClaimStatus[] = [
  'established',
  'probable',
  'contested',
  'weakened',
  'collapsed',
];

export interface ReturnContext {
  label: string;
  to: string;
}

export interface EventCardProps {
  event: CompiledEventSummary;
  compact?: boolean;
  showHotBadge?: boolean;
  referenceGeneratedAt?: string;
  returnContext?: ReturnContext;
}

export function EventCard({
  event,
  compact = false,
  showHotBadge = false,
  referenceGeneratedAt,
  returnContext,
}: EventCardProps) {
  const totalConclusions = Math.max(1, event.counts.conclusions);
  const recent = isRecentPublished(event.publishedAt, referenceGeneratedAt);
  const isRevised = recent && (event.revision ?? 1) >= 2;
  const isNew = recent && (event.revision ?? 1) === 1;
  const hotStyle = HOT_REASON_META[event.hotReasonKind];
  const linkState = returnContext ? { returnContext } : undefined;

  if (compact) {
    return (
      <Link
        to={`/event/${event.id}`}
        state={linkState}
        data-testid={`event-card-${event.id}`}
        className="group archival-card rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--fw-border-strong)] hover:shadow-sm transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#991B1B]/40"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-mono-tabular font-semibold text-[#991B1B] dark:text-[#F87171]">
              {event.dateDisplay}
            </span>
            <span
              className={`px-1.5 py-0.2 rounded border font-medium ${CATEGORY_META[event.category].bgClass} ${CATEGORY_META[event.category].textClass} ${CATEGORY_META[event.category].borderClass}`}
            >
              {CATEGORY_META[event.category].label}
            </span>
            {showHotBadge && (
              <span
                className={`px-1.5 py-0.2 rounded border font-medium ${hotStyle.bgClass} ${hotStyle.textClass} ${hotStyle.borderClass}`}
              >
                {event.hotReason}
              </span>
            )}
            <PreviewDraftBadge isDraft={event.isPreviewDraft} />
            {isNew && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#F0F7F2] dark:bg-[#1E5631]/25 text-[#1E5631] dark:text-[#4ADE80] border border-[#B8DCC3] dark:border-[#4ADE80]/35 font-mono-tabular font-semibold">
                NEW
              </span>
            )}
            {isRevised && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#EFF6FF] dark:bg-[#1D4ED8]/22 text-[#1D4ED8] dark:text-[#93C5FD] border border-[#BFDBFE] dark:border-[#60A5FA]/35 font-medium">
                已修订
              </span>
            )}
          </div>

          <h3 className="font-serif-editorial text-base sm:text-lg font-bold text-[var(--fw-ink)] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors truncate">
            {event.title}
          </h3>

          <p className="text-xs text-[var(--fw-ink-secondary)] truncate">
            {event.coreQuestion}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0 text-xs font-mono-tabular">
          <div className="flex items-center gap-2 text-[var(--fw-ink-muted)]">
            <span>均置信 {formatPct(event.avgConclusionConfidence)}</span>
            <span>·</span>
            <span>{event.counts.evidence} 论据</span>
            <span>·</span>
            <span className="text-[#B45309] dark:text-[#FBBF24]">
              {event.counts.keystones} 基石
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-sans font-medium text-[#991B1B] dark:text-[#F87171] group-hover:translate-x-0.5 transition-transform">
            <span>考辨</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={`/event/${event.id}`}
      state={linkState}
      data-testid={`event-card-${event.id}`}
      className="group archival-card rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5 hover:border-[var(--fw-border-strong)] hover:shadow-md transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#991B1B]/40"
    >
      <div className="space-y-4">
        {/* Top Metadata Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)] font-medium">
              {event.eraLabel ?? ERA_LABELS[event.era]}
            </span>
            <span
              className={`px-2 py-0.5 rounded border font-medium ${CATEGORY_META[event.category].bgClass} ${CATEGORY_META[event.category].textClass} ${CATEGORY_META[event.category].borderClass}`}
            >
              {CATEGORY_META[event.category].label}
            </span>
            <PreviewDraftBadge isDraft={event.isPreviewDraft} />
            {isNew && (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#F0F7F2] dark:bg-[#1E5631]/25 text-[#1E5631] dark:text-[#4ADE80] border border-[#B8DCC3] dark:border-[#4ADE80]/35 font-mono-tabular font-semibold">
                NEW
              </span>
            )}
            {isRevised && (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#EFF6FF] dark:bg-[#1D4ED8]/22 text-[#1D4ED8] dark:text-[#93C5FD] border border-[#BFDBFE] dark:border-[#60A5FA]/35 font-medium">
                已修订
              </span>
            )}
          </div>
          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] inline-flex items-center gap-1 shrink-0">
            <MapPin className="w-3 h-3" />
            <span>{event.region}</span>
          </span>
        </div>

        {/* Optional Explainable Hot Reason Badge */}
        {showHotBadge && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              data-testid={`hot-reason-${event.id}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-medium ${hotStyle.bgClass} ${hotStyle.textClass} ${hotStyle.borderClass}`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>{event.hotReason}</span>
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
              关注度 {event.hotnessScore.toFixed(1)}
            </span>
          </div>
        )}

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

        {/* Pure Display Figure Chips (no nested links inside card) */}
        {event.figures.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <Users className="w-3.5 h-3.5 text-[var(--fw-ink-muted)] shrink-0" />
            {event.figures.slice(0, 3).map((fig) => (
              <span
                key={fig.id}
                className="px-2 py-0.5 rounded-full bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)]"
              >
                {fig.name}
              </span>
            ))}
            {event.figures.length > 3 && (
              <span className="font-mono-tabular text-[var(--fw-ink-muted)]">
                +{event.figures.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Consensus Health Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--fw-ink-muted)]">
              核心结论共识健康度
            </span>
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
