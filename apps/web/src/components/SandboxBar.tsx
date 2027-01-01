import {
  AlertTriangle,
  ExternalLink,
  Flame,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  EvidenceItem,
  FragilityMatrix,
  ImpactReport,
  OverrideMap,
} from '@factwiki/schema';
import {
  EVIDENCE_STATUS_META,
  formatPct,
  getEventGitHubUrl,
} from '../lib/labels';
import { PublicRepoAction } from '@preview-controls';

interface SandboxBarProps {
  eventId: string;
  evidenceMap: Map<string, EvidenceItem>;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  fragility: FragilityMatrix;
  onTriggerMostLethal: () => void;
  onResetAll: () => void;
  onRemoveOverride: (evidenceId: string) => void;
  onSelectNode: (nodeId: string) => void;
}

export function SandboxBar({
  eventId,
  evidenceMap,
  overrides,
  impactReport,
  fragility,
  onTriggerMostLethal,
  onResetAll,
  onRemoveOverride,
  onSelectNode,
}: SandboxBarProps) {
  const overrideEntries = Object.entries(overrides);
  const isActive = overrideEntries.length > 0;
  const { metrics } = impactReport;
  const mostLethalId = fragility.mostLethalEvidenceId;
  const mostLethalTitle = mostLethalId
    ? evidenceMap.get(mostLethalId)?.title
    : undefined;

  return (
    <div
      data-testid="sandbox-bar"
      className={`md:sticky md:top-[calc(4rem+var(--fw-preview-banner-height,0px))] z-30 border-b transition-colors duration-200 ${
        isActive
          ? 'bg-[#FDF0F0] dark:bg-[#261414] border-[#F5C2C2] dark:border-[#F87171]/40 shadow-sm'
          : 'bg-[var(--fw-surface)] border-[var(--fw-border)]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Sandbox Status & Live Blast-Radius KPIs */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              {isActive ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#991B1B] text-[#FAF7F2] text-xs font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>反事实推翻沙盒激活</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F0F7F2] dark:bg-[#1E5631]/25 text-[#1E5631] dark:text-[#4ADE80] border border-[#B8DCC3] dark:border-[#4ADE80]/35 text-xs font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>原始史实基准状态</span>
                </span>
              )}
            </div>

            {isActive ? (
              <div
                data-testid="sandbox-metrics"
                className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular"
              >
                <span className="px-2 py-0.5 rounded bg-[#991B1B]/12 dark:bg-[#F87171]/18 text-[#991B1B] dark:text-[#FCA5A5] font-semibold">
                  崩塌 {metrics.collapsedConclusions}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#B45309]/12 dark:bg-[#FBBF24]/18 text-[#B45309] dark:text-[#FBBF24] font-semibold">
                  动摇/降级 {metrics.downgradedConclusions}
                </span>
                {metrics.reinstatedOrUpgradedConclusions > 0 && (
                  <span className="px-2 py-0.5 rounded bg-[#1E5631]/12 dark:bg-[#4ADE80]/18 text-[#1E5631] dark:text-[#4ADE80] font-semibold">
                    反转/复权 {metrics.reinstatedOrUpgradedConclusions}
                  </span>
                )}
                <span className="text-[var(--fw-ink-secondary)]">
                  波及{' '}
                  <strong className="text-[var(--fw-ink)]">
                    {metrics.totalAffectedConclusions}
                  </strong>{' '}
                  项结论 ·{' '}
                  {metrics.maxConfidenceDrop > 0 ? (
                    <strong className="text-[#991B1B] dark:text-[#F87171]">
                      最大降幅 -{formatPct(metrics.maxConfidenceDrop)}
                    </strong>
                  ) : (
                    <strong className="text-[#1E5631] dark:text-[#4ADE80]">
                      最大复权 +{formatPct(metrics.maxConfidenceGain)}
                    </strong>
                  )}
                </span>
              </div>
            ) : (
              <p className="text-xs text-[var(--fw-ink-secondary)]">
                点击下方任意论据的「假设推翻」或图谱节点，浏览器实时运行 TMS 引擎重算全部结论。
              </p>
            )}
          </div>

          {/* Right: Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mostLethalId && (
              <button
                type="button"
                onClick={onTriggerMostLethal}
                data-testid="btn-refute-most-lethal"
                title={
                  mostLethalTitle
                    ? `一键模拟推翻最致命论据：${mostLethalTitle}`
                    : '一键模拟推翻最致命论据'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF7F2] shadow-xs transition-colors cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>一键模拟推翻最致命论据</span>
              </button>
            )}

            <button
              type="button"
              onClick={onResetAll}
              disabled={!isActive}
              data-testid="btn-reset-sandbox"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                isActive
                  ? 'bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] border-[var(--fw-border-strong)] cursor-pointer'
                  : 'bg-[var(--fw-surface-alt)]/50 text-[var(--fw-ink-muted)] border-[var(--fw-border)] opacity-60 cursor-not-allowed'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重置为原始史实</span>
            </button>

            <PublicRepoAction
              href={getEventGitHubUrl(eventId)}
              actionKind="edit-pr"
              testId="link-github-pr"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] transition-colors"
            >
              <span>在 GitHub 上发起史料修订 PR</span>
              <ExternalLink className="w-3 h-3 opacity-70" />
            </PublicRepoAction>
          </div>
        </div>

        {/* Active Overridden Evidence Chips */}
        {isActive && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#F5C2C2]/60 dark:border-[#F87171]/20">
            <span className="text-[11px] font-medium text-[#991B1B] dark:text-[#FCA5A5] mr-1">
              当前假设变更（{overrideEntries.length}）：
            </span>
            {overrideEntries.map(([evId, ov]) => {
              const ev = evidenceMap.get(evId);
              const statusMeta = EVIDENCE_STATUS_META[ov.status];
              return (
                <span
                  key={evId}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-0.5 rounded-full text-xs bg-[var(--fw-surface)] border border-[#F5C2C2] dark:border-[#F87171]/40 text-[var(--fw-ink)] shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => onSelectNode(evId)}
                    className="hover:underline truncate max-w-[200px] sm:max-w-[260px] cursor-pointer text-left"
                    title={ev?.title ?? evId}
                  >
                    {ev?.title ?? evId}
                  </button>
                  <span
                    className={`font-mono-tabular text-[10px] px-1.5 py-0.2 rounded ${statusMeta.bgClass} ${statusMeta.textClass}`}
                  >
                    → {statusMeta.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveOverride(evId)}
                    aria-label={`撤销对「${ev?.title ?? evId}」的假设`}
                    className="p-0.5 rounded-full hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-muted)] hover:text-[var(--fw-ink)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
