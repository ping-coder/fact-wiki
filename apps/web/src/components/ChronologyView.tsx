import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileText,
  Info,
  X,
} from 'lucide-react';
import {
  compareChronicleSortKeys,
  inferTimelineScope,
  parseTimelineSortKeyYear,
  type CompiledEvent,
  type ImpactReport,
  type OverrideMap,
} from '@factwiki/schema';
import {
  CLAIM_STATUS_META,
  EVIDENCE_STATUS_META,
  TIMELINE_SCOPE_META,
} from '../lib/labels';

interface ChronologyViewProps {
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  onSelectNode: (nodeId: string) => void;
  highlightedEntryId?: string | null;
  locationKey?: string;
}

export function ChronologyView({
  compiled,
  overrides,
  impactReport,
  onSelectNode,
  highlightedEntryId = null,
  locationKey = '',
}: ChronologyViewProps) {
  const sortedTimeline = useMemo(
    () =>
      [...compiled.timeline].sort((a, b) =>
        compareChronicleSortKeys(
          { year: a.year, sortKey: a.sortKey, id: a.id },
          { year: b.year, sortKey: b.sortKey, id: b.id },
        ),
      ),
    [compiled.timeline],
  );

  const entryExists = useMemo(
    () =>
      Boolean(
        highlightedEntryId &&
          compiled.timeline.some((t) => t.id === highlightedEntryId),
      ),
    [compiled.timeline, highlightedEntryId],
  );

  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(
    null,
  );
  const [dismissedMissingKey, setDismissedMissingKey] = useState<string | null>(
    null,
  );
  const consumedKeyRef = useRef<string | null>(null);

  const missingKey =
    highlightedEntryId && !entryExists
      ? `${compiled.event.id}::${highlightedEntryId}::${locationKey}`
      : null;

  useEffect(() => {
    if (!highlightedEntryId || !entryExists) {
      setActiveHighlightId(null);
      return;
    }

    const consumeKey = `${compiled.event.id}::${highlightedEntryId}::${locationKey}`;
    if (consumedKeyRef.current === consumeKey) {
      return;
    }
    consumedKeyRef.current = consumeKey;

    setActiveHighlightId(highlightedEntryId);

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el = document.getElementById(`timeline-${highlightedEntryId}`);
        if (!el) return;
        const prefersReducedMotion =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({
          behavior: prefersReducedMotion ? 'instant' : 'smooth',
          block: 'center',
        });
        el.focus({ preventScroll: true });
      });
    });

    const timer = window.setTimeout(() => {
      setActiveHighlightId((prev) =>
        prev === highlightedEntryId ? null : prev,
      );
    }, 4000);

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
    };
  }, [compiled.event.id, entryExists, highlightedEntryId, locationKey]);

  const evidenceMap = useMemo(
    () => new Map(compiled.evidence.map((e) => [e.id, e])),
    [compiled.evidence],
  );
  const claimMap = useMemo(
    () => new Map(compiled.claims.map((c) => [c.id, c])),
    [compiled.claims],
  );

  // Group consecutively by phase while preserving sort order
  const phases = useMemo(() => {
    const groups: Array<{ phase: string; entries: typeof sortedTimeline }> = [];
    for (const entry of sortedTimeline) {
      const last = groups[groups.length - 1];
      if (last && last.phase === entry.phase) {
        last.entries.push(entry);
      } else {
        groups.push({ phase: entry.phase, entries: [entry] });
      }
    }
    return groups;
  }, [sortedTimeline]);

  const affectedTimelineSet = new Set(impactReport.affectedTimelineIds);
  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="space-y-6" data-testid="chronology-view">
      {missingKey && dismissedMissingKey !== missingKey && (
        <div
          data-testid="timeline-entry-missing-notice"
          role="status"
          className="rounded-xl border border-[#F4D58D] dark:border-[#FBBF24]/40 bg-[#FFFBEB] dark:bg-[#B45309]/18 px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#92400E] dark:text-[#FDE68A]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 shrink-0" />
            <span className="leading-relaxed">
              未能在当前事件时间轴中找到指定节点（
              <code className="font-mono-tabular">{highlightedEntryId}</code>
              ），已为你展示本事件完整时间轴。
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedMissingKey(missingKey)}
            aria-label="关闭提示"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[var(--fw-border)]">
        <div>
          <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
            全景史实时间轴（论据锚定）
          </h2>
          <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] mt-0.5">
            每条纪年节点均绑定具体论据；若你在沙盒中推翻其支撑论据，受影响的时序叙事将实时标示动摇。
          </p>
        </div>
        {hasOverrides && affectedTimelineSet.size > 0 && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#FEF2F2] dark:bg-[#991B1B]/28 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/40 self-start sm:self-auto">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{affectedTimelineSet.size} 条时间轴节点史实支撑受损</span>
          </span>
        )}
      </div>

      <div className="space-y-8">
        {phases.map((group, gIdx) => (
          <section key={`${group.phase}-${gIdx}`} className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border-strong)] text-[var(--fw-ink)]">
                阶段 {String(gIdx + 1).padStart(2, '0')}
              </span>
              <h3 className="font-serif-editorial text-lg font-bold text-[var(--fw-ink)]">
                {group.phase}
              </h3>
              <div className="flex-1 h-px bg-[var(--fw-border)]" />
            </div>

            <div className="relative pl-6 sm:pl-8 space-y-4 before:content-[''] before:absolute before:left-2.5 sm:before:left-3 before:top-2 before:bottom-2 before:w-px before:bg-[var(--fw-border-strong)]">
              {group.entries.map((entry) => {
                const refutedBackingIds = entry.evidenceIds.filter(
                  (id) =>
                    impactReport.simulated.evidence[id]?.effectiveStatus ===
                    'refuted',
                );
                const weakenedBackingIds = entry.evidenceIds.filter((id) => {
                  const st =
                    impactReport.simulated.evidence[id]?.effectiveStatus;
                  return st === 'weakened' || st === 'contested';
                });
                const allRefuted =
                  refutedBackingIds.length > 0 &&
                  refutedBackingIds.length === entry.evidenceIds.length;
                const isCompromised =
                  refutedBackingIds.length > 0 ||
                  affectedTimelineSet.has(entry.id);
                const isHighlighted = activeHighlightId === entry.id;
                const resolvedYear =
                  entry.year ??
                  parseTimelineSortKeyYear(entry.sortKey) ??
                  compiled.event.startYear;
                const scope = inferTimelineScope(
                  entry,
                  resolvedYear,
                  compiled.event,
                );
                const scopeMeta = TIMELINE_SCOPE_META[scope];

                return (
                  <article
                    key={entry.id}
                    id={`timeline-${entry.id}`}
                    tabIndex={-1}
                    data-testid={`timeline-entry-${entry.id}`}
                    data-highlighted={isHighlighted ? 'true' : undefined}
                    className={`relative archival-card rounded-xl p-4 sm:p-5 scroll-mt-[calc(9.5rem+var(--fw-preview-banner-height,0px))] focus:outline-none transition-all duration-200 ${
                      isHighlighted
                        ? 'ring-2 ring-[#991B1B] dark:ring-[#F87171] border-[#991B1B] dark:border-[#F87171] bg-[#FEF2F2]/65 dark:bg-[#991B1B]/22 shadow-md'
                        : allRefuted
                          ? 'opacity-65 border-[#991B1B] dark:border-[#F87171] bg-[#FEF2F2]/40 dark:bg-[#991B1B]/12'
                          : isCompromised
                            ? 'border-[#B45309] dark:border-[#FBBF24] bg-[#FFFBEB]/40 dark:bg-[#B45309]/10'
                            : ''
                    }`}
                  >
                    {/* Timeline Node Dot */}
                    <span
                      className={`absolute -left-[22px] sm:-left-[26px] top-5 w-3 h-3 rounded-full border-2 border-[var(--fw-paper)] ${
                        isHighlighted
                          ? 'bg-[#991B1B] dark:bg-[#F87171] scale-125'
                          : allRefuted
                            ? 'bg-[#991B1B] dark:bg-[#F87171]'
                            : isCompromised
                              ? 'bg-[#B45309] dark:bg-[#FBBF24]'
                              : 'bg-[#1E5631] dark:bg-[#4ADE80]'
                      }`}
                    />

                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{entry.dateDisplay}</span>
                          </span>
                          {scope !== 'core' && (
                            <span
                              className={`px-2 py-0.2 rounded-full text-[10px] font-medium border ${scopeMeta.bgClass} ${scopeMeta.textClass} ${scopeMeta.borderClass}`}
                            >
                              {scopeMeta.shortLabel}
                            </span>
                          )}
                        </div>

                        {allRefuted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#991B1B] text-[#FAF7F2]">
                            <AlertTriangle className="w-3 h-3" />
                            <span>全部支撑论据已被推翻（叙事失据）</span>
                          </span>
                        ) : refutedBackingIds.length > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF2F2] dark:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/40">
                            <AlertTriangle className="w-3 h-3" />
                            <span>
                              {refutedBackingIds.length}/
                              {entry.evidenceIds.length} 条支撑论据已推翻
                            </span>
                          </span>
                        ) : weakenedBackingIds.length > 0 && hasOverrides ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FFFBEB] dark:bg-[#B45309]/22 text-[#B45309] dark:text-[#FBBF24] border border-[#F4D58D] dark:border-[#FBBF24]/35">
                            <span>支撑论据存疑</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#1E5631] dark:text-[#4ADE80]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>论据完整</span>
                          </span>
                        )}
                      </div>

                      <h4
                        className={`font-serif-editorial text-base sm:text-lg font-bold text-[var(--fw-ink)] ${
                          allRefuted
                            ? 'line-through decoration-[#991B1B]/70'
                            : ''
                        }`}
                      >
                        {entry.title}
                      </h4>
                      <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                        {entry.summary}
                      </p>

                      {/* Backing Evidence Chips */}
                      <div className="pt-2 border-t border-dashed border-[var(--fw-border)] flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[var(--fw-ink-muted)] inline-flex items-center gap-1 mr-1">
                          <FileText className="w-3 h-3" />
                          <span>支撑论据：</span>
                        </span>
                        {entry.evidenceIds.map((evId) => {
                          const ev = evidenceMap.get(evId);
                          const evalEv = impactReport.simulated.evidence[evId];
                          const status =
                            evalEv?.effectiveStatus ?? ev?.status ?? 'verified';
                          const meta = EVIDENCE_STATUS_META[status];
                          return (
                            <button
                              key={evId}
                              type="button"
                              onClick={() => onSelectNode(evId)}
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] border transition-opacity hover:opacity-85 cursor-pointer ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${
                                status === 'refuted' ? 'line-through' : ''
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                              />
                              <span className="truncate max-w-[220px]">
                                {ev?.title ?? evId}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Linked Claims Chips */}
                      {entry.claimIds.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-[var(--fw-ink-muted)] mr-1">
                            关联命题：
                          </span>
                          {entry.claimIds.map((clId) => {
                            const cl = claimMap.get(clId);
                            const evalCl = impactReport.simulated.claims[clId];
                            const meta = evalCl
                              ? CLAIM_STATUS_META[evalCl.status]
                              : null;
                            return (
                              <button
                                key={clId}
                                type="button"
                                onClick={() => onSelectNode(clId)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] cursor-pointer"
                              >
                                {meta && (
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                                  />
                                )}
                                <span className="truncate max-w-[220px]">
                                  {cl?.title ?? clId}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
