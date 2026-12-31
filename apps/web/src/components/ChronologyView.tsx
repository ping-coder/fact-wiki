import { AlertTriangle, Calendar, CheckCircle2, FileText } from 'lucide-react';
import type {
  CompiledEvent,
  ImpactReport,
  OverrideMap,
} from '@factwiki/schema';
import { CLAIM_STATUS_META, EVIDENCE_STATUS_META } from '../lib/labels';

interface ChronologyViewProps {
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  onSelectNode: (nodeId: string) => void;
}

export function ChronologyView({
  compiled,
  overrides,
  impactReport,
  onSelectNode,
}: ChronologyViewProps) {
  const sortedTimeline = [...compiled.timeline].sort((a, b) =>
    a.sortKey.localeCompare(b.sortKey),
  );

  const evidenceMap = new Map(compiled.evidence.map((e) => [e.id, e]));
  const claimMap = new Map(compiled.claims.map((c) => [c.id, c]));

  // Group consecutively by phase while preserving sort order
  const phases: Array<{ phase: string; entries: typeof sortedTimeline }> = [];
  for (const entry of sortedTimeline) {
    const last = phases[phases.length - 1];
    if (last && last.phase === entry.phase) {
      last.entries.push(entry);
    } else {
      phases.push({ phase: entry.phase, entries: [entry] });
    }
  }

  const affectedTimelineSet = new Set(impactReport.affectedTimelineIds);
  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="space-y-6" data-testid="chronology-view">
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
                  (id) => impactReport.simulated.evidence[id]?.effectiveStatus === 'refuted',
                );
                const weakenedBackingIds = entry.evidenceIds.filter((id) => {
                  const st = impactReport.simulated.evidence[id]?.effectiveStatus;
                  return st === 'weakened' || st === 'contested';
                });
                const allRefuted =
                  refutedBackingIds.length > 0 &&
                  refutedBackingIds.length === entry.evidenceIds.length;
                const isCompromised =
                  refutedBackingIds.length > 0 || affectedTimelineSet.has(entry.id);

                return (
                  <article
                    key={entry.id}
                    data-testid={`timeline-entry-${entry.id}`}
                    className={`relative archival-card rounded-xl p-4 sm:p-5 transition-all duration-200 ${
                      allRefuted
                        ? 'opacity-65 border-[#991B1B] dark:border-[#F87171] bg-[#FEF2F2]/40 dark:bg-[#991B1B]/12'
                        : isCompromised
                          ? 'border-[#B45309] dark:border-[#FBBF24] bg-[#FFFBEB]/40 dark:bg-[#B45309]/10'
                          : ''
                    }`}
                  >
                    {/* Timeline Node Dot */}
                    <span
                      className={`absolute -left-[22px] sm:-left-[26px] top-5 w-3 h-3 rounded-full border-2 border-[var(--fw-paper)] ${
                        allRefuted
                          ? 'bg-[#991B1B] dark:bg-[#F87171]'
                          : isCompromised
                            ? 'bg-[#B45309] dark:bg-[#FBBF24]'
                            : 'bg-[#1E5631] dark:bg-[#4ADE80]'
                      }`}
                    />

                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{entry.dateDisplay}</span>
                        </span>

                        {allRefuted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#991B1B] text-[#FAF7F2]">
                            <AlertTriangle className="w-3 h-3" />
                            <span>全部支撑论据已被推翻（叙事失据）</span>
                          </span>
                        ) : refutedBackingIds.length > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF2F2] dark:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/40">
                            <AlertTriangle className="w-3 h-3" />
                            <span>
                              {refutedBackingIds.length}/{entry.evidenceIds.length}{' '}
                              条支撑论据已推翻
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
                          allRefuted ? 'line-through decoration-[#991B1B]/70' : ''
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
                          const status = evalEv?.effectiveStatus ?? ev?.status ?? 'verified';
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
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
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
                                  <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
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
