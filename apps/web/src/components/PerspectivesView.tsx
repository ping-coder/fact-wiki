import { Flame, RotateCcw, Scale, ShieldAlert, Users } from 'lucide-react';
import type {
  CompiledEvent,
  EvidenceStatus,
  ImpactReport,
  OverrideMap,
} from '@factwiki/schema';
import {
  CLAIM_STATUS_META,
  formatPct,
  formatSignedDelta,
} from '../lib/labels';
import { PerspectiveStatusBadge } from './StatusBadge';

interface PerspectivesViewProps {
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  onSelectNode: (nodeId: string) => void;
  onSetEvidenceStatus: (evidenceId: string, status: EvidenceStatus | null) => void;
}

export function PerspectivesView({
  compiled,
  overrides,
  impactReport,
  onSelectNode,
  onSetEvidenceStatus,
}: PerspectivesViewProps) {
  const evidenceMap = new Map(compiled.evidence.map((e) => [e.id, e]));
  const claimMap = new Map(compiled.claims.map((c) => [c.id, c]));
  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="space-y-6" data-testid="perspectives-view">
      <div className="pb-2 border-b border-[var(--fw-border)]">
        <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
          多维史学视角与学派争议对照
        </h2>
        <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] mt-0.5">
          不同历史学派与学者各依据哪些核心论据、又受哪些反证制约？在沙盒中推翻论据，实时观察各学派的「存续度」消长。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {compiled.perspectives.map((p) => {
          const simP = impactReport.simulated.perspectives[p.id];
          const baseP = impactReport.baseline.perspectives[p.id];
          if (!simP || !baseP) return null;

          const delta = simP.viabilityScore - baseP.viabilityScore;
          const hasDelta = hasOverrides && Math.abs(delta) >= 0.05;

          return (
            <article
              key={p.id}
              data-testid={`perspective-card-${p.id}`}
              className={`archival-card rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5 ${
                hasDelta && delta < -5
                  ? 'border-[#991B1B] dark:border-[#F87171]'
                  : hasDelta && delta > 5
                    ? 'border-[#1E5631] dark:border-[#4ADE80]'
                    : ''
              }`}
            >
              <div className="space-y-4">
                {/* School header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-serif-editorial text-lg font-bold text-[var(--fw-ink)]">
                      {p.school}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[var(--fw-ink-muted)] flex-wrap">
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>代表学者 / 典籍：{p.proponents.join('、')}</span>
                    </div>
                  </div>
                  <PerspectiveStatusBadge status={simP.status} />
                </div>

                {/* Live Viability Meter */}
                <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-3.5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[var(--fw-ink-secondary)] inline-flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5" />
                      <span>当前沙盒下学派存续度</span>
                    </span>
                    <div className="flex items-baseline gap-1.5 font-mono-tabular">
                      <span className="text-base font-bold text-[var(--fw-ink)]">
                        {formatPct(simP.viabilityScore)}
                      </span>
                      {hasDelta && (
                        <span
                          className={`text-xs font-semibold px-1.5 rounded ${
                            delta < 0
                              ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5]'
                              : 'bg-[#F0F7F2] dark:bg-[#1E5631]/30 text-[#1E5631] dark:text-[#4ADE80]'
                          }`}
                        >
                          {formatSignedDelta(delta)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--fw-surface-alt)] overflow-hidden border border-[var(--fw-border)]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(0, Math.min(100, simP.viabilityScore))}%`,
                        backgroundColor:
                          simP.status === 'dominant'
                            ? '#1E5631'
                            : simP.status === 'viable'
                              ? '#1D4ED8'
                              : simP.status === 'pressured'
                                ? '#B45309'
                                : '#991B1B',
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[var(--fw-ink-muted)]">
                    <span>
                      依托论据完整 {simP.intactReliedCount}/
                      {p.reliesOnEvidenceIds.length}
                      {simP.refutedReliedCount > 0 && (
                        <strong className="text-[#991B1B] dark:text-[#F87171] ml-1">
                          （已推翻 {simP.refutedReliedCount}）
                        </strong>
                      )}
                    </span>
                    <span>有效反证 {simP.activeChallengeCount} 条</span>
                  </div>
                </div>

                {/* Summary */}
                <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                  {p.summary}
                </p>

                {/* Relies On Evidence */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#1E5631] dark:text-[#4ADE80]">
                    核心依托论据（{p.reliesOnEvidenceIds.length}）
                  </div>
                  <div className="space-y-1.5">
                    {p.reliesOnEvidenceIds.map((evId) => {
                      const ev = evidenceMap.get(evId);
                      const evalEv = impactReport.simulated.evidence[evId];
                      const isRefuted = evalEv?.effectiveStatus === 'refuted';
                      const isOverridden = Boolean(overrides[evId]);
                      return (
                        <div
                          key={evId}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs ${
                            isRefuted
                              ? 'bg-[#FEF2F2]/80 dark:bg-[#991B1B]/22 border-[#F5C2C2] dark:border-[#F87171]/40'
                              : 'bg-[var(--fw-paper)] border-[var(--fw-border)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectNode(evId)}
                            className={`text-left hover:underline truncate cursor-pointer ${
                              isRefuted
                                ? 'line-through text-[#991B1B] dark:text-[#FCA5A5]'
                                : 'text-[var(--fw-ink)]'
                            }`}
                          >
                            {ev?.title ?? evId}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSetEvidenceStatus(
                                evId,
                                isRefuted && isOverridden ? null : 'refuted',
                              )
                            }
                            className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded hover:bg-[var(--fw-surface-alt)] text-[#991B1B] dark:text-[#FCA5A5] cursor-pointer"
                            title={isRefuted ? '恢复此论据' : '在沙盒中假设推翻此论据'}
                          >
                            {isRefuted && isOverridden ? (
                              <>
                                <RotateCcw className="w-3 h-3" />
                                <span>恢复</span>
                              </>
                            ) : (
                              <>
                                <Flame className="w-3 h-3" />
                                <span>推翻</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Challenged By Evidence */}
                {p.challengedByEvidenceIds.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] inline-flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>主要反证与挑战（{p.challengedByEvidenceIds.length}）</span>
                    </div>
                    <div className="space-y-1.5">
                      {p.challengedByEvidenceIds.map((evId) => {
                        const ev = evidenceMap.get(evId);
                        const evalEv = impactReport.simulated.evidence[evId];
                        const isRefuted = evalEv?.effectiveStatus === 'refuted';
                        const isOverridden = Boolean(overrides[evId]);
                        return (
                          <div
                            key={evId}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs ${
                              isRefuted
                                ? 'bg-[#F0F7F2]/80 dark:bg-[#1E5631]/20 border-[#B8DCC3] dark:border-[#4ADE80]/35'
                                : 'bg-[var(--fw-paper)] border-[var(--fw-border)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectNode(evId)}
                              className={`text-left hover:underline truncate cursor-pointer ${
                                isRefuted
                                  ? 'line-through text-[#1E5631] dark:text-[#4ADE80]'
                                  : 'text-[var(--fw-ink-secondary)]'
                              }`}
                            >
                              {ev?.title ?? evId}
                              {isRefuted && '（反证已解除）'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onSetEvidenceStatus(
                                  evId,
                                  isRefuted && isOverridden ? null : 'refuted',
                                )
                              }
                              className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] cursor-pointer"
                            >
                              {isRefuted && isOverridden ? '恢复' : '推翻反证'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Supported Claims Footer */}
              <div className="pt-3 border-t border-[var(--fw-border)] space-y-1.5">
                <div className="text-[11px] font-medium text-[var(--fw-ink-muted)]">
                  关联支持的核心命题（均置信 {formatPct(simP.avgSupportedClaimConfidence)}）
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {p.supportedClaimIds.map((clId) => {
                    const cl = claimMap.get(clId);
                    const evalCl = impactReport.simulated.claims[clId];
                    const meta = evalCl ? CLAIM_STATUS_META[evalCl.status] : null;
                    return (
                      <button
                        key={clId}
                        type="button"
                        onClick={() => onSelectNode(clId)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-[var(--fw-surface-alt)] hover:bg-[var(--fw-surface-hover)] border border-[var(--fw-border)] text-[var(--fw-ink)] cursor-pointer"
                      >
                        {meta && (
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        )}
                        <span className="truncate max-w-[230px]">
                          {cl?.title ?? clId}
                        </span>
                        {evalCl && (
                          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                            {formatPct(evalCl.effectiveConfidence)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
