import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Flame,
  GitMerge,
  Layers,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  ClaimNode,
  CompiledEvent,
  EvidenceStatus,
  ImpactReport,
  OverrideMap,
} from '@factwiki/schema';
import {
  STATUS_CHANGE_LABELS,
  formatPct,
  formatSignedDelta,
} from '../lib/labels';
import { ClaimStatusBadge, ConfidenceMeter, RelationBadge } from './StatusBadge';

interface ConclusionsDashboardProps {
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  onSelectNode: (nodeId: string) => void;
  onSetEvidenceStatus: (evidenceId: string, status: EvidenceStatus | null) => void;
  onJumpToDag: () => void;
}

export function ConclusionsDashboard({
  compiled,
  overrides,
  impactReport,
  onSelectNode,
  onSetEvidenceStatus,
  onJumpToDag,
}: ConclusionsDashboardProps) {
  const conclusions = compiled.claims.filter((c) => c.layer === 'conclusion');
  const subClaims = compiled.claims.filter((c) => c.layer === 'sub_claim');

  // Auto-open vulnerability panel on first conclusion or toggled conclusions
  const [expandedClaimId, setExpandedClaimId] = useState<string | null>(
    conclusions[0]?.id ?? null,
  );
  const [showSubClaims, setShowSubClaims] = useState(false);

  const nodeTitleMap = new Map<string, string>([
    ...compiled.evidence.map((e) => [e.id, e.title] as const),
    ...compiled.claims.map((c) => [c.id, c.title] as const),
  ]);

  const traceByClaim = new Map(
    impactReport.affectedClaims.map((t) => [t.claimId, t]),
  );

  const hasOverrides = Object.keys(overrides).length > 0;

  return (
    <div className="space-y-8" data-testid="conclusions-dashboard">
      {/* Top guidance strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[var(--fw-border)]">
        <div>
          <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
            核心史学结论与级联波及面板
          </h2>
          <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] mt-0.5">
            共 {conclusions.length} 项核心结论（由 {subClaims.length} 项中间推论与{' '}
            {compiled.evidence.length} 条原子论据实时推导，零硬编码状态）。点击任一结论展开其承重论据脆弱度分析。
          </p>
        </div>
        <button
          type="button"
          onClick={onJumpToDag}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] transition-colors self-start sm:self-auto cursor-pointer shrink-0"
        >
          <GitMerge className="w-3.5 h-3.5 text-[#991B1B] dark:text-[#F87171]" />
          <span>在依赖图谱中查看传导链</span>
        </button>
      </div>

      {/* Conclusions List */}
      <div className="space-y-5">
        {conclusions.map((claim, idx) => (
          <ConclusionCard
            key={claim.id}
            index={idx + 1}
            claim={claim}
            compiled={compiled}
            overrides={overrides}
            impactReport={impactReport}
            trace={traceByClaim.get(claim.id)}
            nodeTitleMap={nodeTitleMap}
            hasOverrides={hasOverrides}
            isExpanded={expandedClaimId === claim.id}
            onToggleExpand={() =>
              setExpandedClaimId((prev) => (prev === claim.id ? null : claim.id))
            }
            onSelectNode={onSelectNode}
            onSetEvidenceStatus={onSetEvidenceStatus}
          />
        ))}
      </div>

      {/* Intermediate Sub-Claims Collapsible Section */}
      {subClaims.length > 0 && (
        <section className="archival-card rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSubClaims((v) => !v)}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-[var(--fw-surface-alt)]/60 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-[var(--fw-ink-muted)]" />
              <div>
                <h3 className="font-serif-editorial text-base font-bold text-[var(--fw-ink)]">
                  中间推论层（Sub-Claims · {subClaims.length} 项）
                </h3>
                <p className="text-xs text-[var(--fw-ink-muted)]">
                  承接底层原子论据并向核心结论传导多跳因果波及的枢纽命题
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-[var(--fw-ink-secondary)]">
              {hasOverrides && (
                <span className="font-mono-tabular px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)]">
                  受波及{' '}
                  {
                    impactReport.affectedClaims.filter(
                      (t) => t.layer === 'sub_claim',
                    ).length
                  }{' '}
                  项
                </span>
              )}
              {showSubClaims ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </div>
          </button>

          {showSubClaims && (
            <div className="border-t border-[var(--fw-border)] divide-y divide-[var(--fw-border)]">
              {subClaims.map((sc) => {
                const sim = impactReport.simulated.claims[sc.id];
                const base = impactReport.baseline.claims[sc.id];
                const trace = traceByClaim.get(sc.id);
                if (!sim) return null;
                return (
                  <div
                    key={sc.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--fw-paper)]/60"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ClaimStatusBadge status={sim.status} size="xs" />
                        <button
                          type="button"
                          onClick={() => onSelectNode(sc.id)}
                          className="font-serif-editorial text-sm sm:text-base font-bold text-[var(--fw-ink)] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] text-left cursor-pointer"
                        >
                          {sc.title}
                        </button>
                      </div>
                      <p className="text-xs text-[var(--fw-ink-secondary)] leading-relaxed">
                        {sc.statement}
                      </p>
                      {trace && (
                        <div className="text-[11px] font-mono-tabular text-[#991B1B] dark:text-[#FCA5A5]">
                          沙盒变动：{formatSignedDelta(trace.confidenceDelta)}
                          {trace.newlyBrokenRequirements.length > 0 &&
                            ` · 必要前提断裂`}
                        </div>
                      )}
                    </div>
                    <div className="w-full sm:w-48 shrink-0">
                      <ConfidenceMeter
                        value={sim.effectiveConfidence}
                        baselineValue={base?.effectiveConfidence}
                        status={sim.status}
                        compact
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function ConclusionCard({
  index,
  claim,
  compiled,
  overrides,
  impactReport,
  trace,
  nodeTitleMap,
  hasOverrides,
  isExpanded,
  onToggleExpand,
  onSelectNode,
  onSetEvidenceStatus,
}: {
  index: number;
  claim: ClaimNode;
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  trace: ImpactReport['affectedClaims'][number] | undefined;
  nodeTitleMap: Map<string, string>;
  hasOverrides: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSelectNode: (nodeId: string) => void;
  onSetEvidenceStatus: (evidenceId: string, status: EvidenceStatus | null) => void;
}) {
  const sim = impactReport.simulated.claims[claim.id];
  const base = impactReport.baseline.claims[claim.id];
  const vulnerability = compiled.fragility.byClaim[claim.id];

  if (!sim || !base) return null;

  const isCollapsedNow = sim.status === 'collapsed';
  const isShifted = Boolean(trace && hasOverrides);
  const isReinstatement = Boolean(trace?.isReinstatement);
  const changeMeta = trace ? STATUS_CHANGE_LABELS[trace.statusChange] : null;

  return (
    <article
      data-testid={`conclusion-card-${claim.id}`}
      className={`archival-card rounded-xl overflow-hidden transition-all duration-300 ${
        isShifted && isCollapsedNow
          ? 'border-[#991B1B] dark:border-[#F87171] ring-1 ring-[#991B1B]/25'
          : isShifted && isReinstatement
            ? 'border-[#1E5631] dark:border-[#4ADE80] ring-1 ring-[#1E5631]/25'
            : isShifted
              ? 'border-[#B45309] dark:border-[#FBBF24]'
              : ''
      }`}
    >
      <div className="p-5 sm:p-6 space-y-4">
        {/* Top Row: Index, Badges, Delta Pill */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular text-xs font-semibold text-[var(--fw-ink-muted)]">
                结论 #{String(index).padStart(2, '0')}
              </span>
              <ClaimStatusBadge status={sim.status} />
              {isShifted && changeMeta && trace && (
                <span
                  data-testid={`conclusion-delta-${claim.id}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold font-mono-tabular ${changeMeta.toneClass}`}
                >
                  {isReinstatement && <Sparkles className="w-3 h-3" />}
                  <span>{isReinstatement ? '去反驳复权' : changeMeta.label}</span>
                  <span>{formatSignedDelta(trace.confidenceDelta)}</span>
                </span>
              )}
              {claim.consensusLabel && (
                <span className="text-xs text-[var(--fw-ink-muted)]">
                  · {claim.consensusLabel}
                </span>
              )}
            </div>

            <h3 className="font-serif-editorial text-lg sm:text-xl font-bold text-[var(--fw-ink)] leading-snug">
              <button
                type="button"
                onClick={() => onSelectNode(claim.id)}
                className="text-left hover:text-[#991B1B] dark:hover:text-[#FCA5A5] transition-colors cursor-pointer"
              >
                {claim.title}
              </button>
            </h3>
          </div>

          <button
            type="button"
            onClick={() => onSelectNode(claim.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--fw-border)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] transition-colors cursor-pointer shrink-0"
          >
            <span>公式拆解</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Statement & Detail */}
        <p className="text-sm sm:text-[15px] text-[var(--fw-ink)] leading-relaxed font-medium">
          {claim.statement}
        </p>
        <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
          {claim.detail}
        </p>

        {/* Live Animated Confidence Meter */}
        <div className="pt-1">
          <ConfidenceMeter
            value={sim.effectiveConfidence}
            baselineValue={hasOverrides ? base.effectiveConfidence : undefined}
            status={sim.status}
          />
        </div>

        {/* Broken Requires Alert Banner */}
        {sim.brokenRequirementIds.length > 0 && (
          <div
            data-testid={`broken-requires-${claim.id}`}
            className="rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/28 border border-[#F5C2C2] dark:border-[#F87171]/45 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#991B1B] dark:text-[#FCA5A5]"
          >
            <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                必要前提断裂（Broken{' '}
                <code className="font-mono-tabular px-1 py-0.2 rounded bg-[#991B1B]/12 dark:bg-[#F87171]/20">
                  requires
                </code>
                ）— 结论已强制崩塌（置信上限 ≤ 15%）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sim.brokenRequirementIds.map((reqId) => (
                  <button
                    key={reqId}
                    type="button"
                    onClick={() => onSelectNode(reqId)}
                    className="underline decoration-dotted font-medium hover:opacity-80 cursor-pointer"
                  >
                    {nodeTitleMap.get(reqId) ?? reqId}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Exact Propagation Trace when Sandbox is Active */}
        {isShifted && trace && trace.propagationPaths.length > 0 && (
          <div
            data-testid={`propagation-trace-${claim.id}`}
            className={`rounded-lg border px-4 py-3 space-y-2 text-xs ${
              isReinstatement
                ? 'bg-[#F0F7F2]/80 dark:bg-[#1E5631]/20 border-[#B8DCC3] dark:border-[#4ADE80]/35'
                : 'bg-[var(--fw-paper)] border-[var(--fw-border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-semibold text-[var(--fw-ink)]">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle
                  className={`w-3.5 h-3.5 ${
                    isReinstatement
                      ? 'text-[#1E5631] dark:text-[#4ADE80]'
                      : 'text-[#991B1B] dark:text-[#F87171]'
                  }`}
                />
                <span>
                  精确传导路径追踪（{trace.propagationPaths.length} 条因果链触发变动）
                </span>
              </span>
              <span className="font-mono-tabular text-[var(--fw-ink-muted)]">
                {formatPct(trace.baselineConfidence)} → {formatPct(trace.simulatedConfidence)}
              </span>
            </div>

            <div className="space-y-1.5">
              {trace.propagationPaths.slice(0, 6).map((path, pIdx) => (
                <div
                  key={`${path.sourceEvidenceId}-${pIdx}`}
                  className="flex flex-wrap items-center gap-1.5 py-1 border-t border-dashed border-[var(--fw-border)] first:border-none"
                >
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                      path.netPolarity === 'positive'
                        ? 'bg-[#F0F7F2] dark:bg-[#1E5631]/30 text-[#1E5631] dark:text-[#4ADE80]'
                        : path.netPolarity === 'qualifying'
                          ? 'bg-[#EFF6FF] dark:bg-[#1D4ED8]/25 text-[#1D4ED8] dark:text-[#60A5FA]'
                          : 'bg-[#FEF2F2] dark:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5]'
                    }`}
                  >
                    {path.netPolarity === 'positive'
                      ? '去反驳复权'
                      : path.netPolarity === 'qualifying'
                        ? '边界衰减'
                        : '削弱/崩塌'}
                  </span>
                  {path.nodeIds.map((nid, stepIdx) => (
                    <span key={`${nid}-${stepIdx}`} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectNode(nid)}
                        className={`hover:underline cursor-pointer text-left ${
                          stepIdx === 0
                            ? 'font-semibold text-[#991B1B] dark:text-[#FCA5A5]'
                            : 'text-[var(--fw-ink-secondary)]'
                        }`}
                      >
                        {nodeTitleMap.get(nid) ?? nid}
                      </button>
                      {stepIdx < path.relations.length && (
                        <RelationBadge
                          relation={path.relations[stepIdx]!}
                        />
                      )}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Expandable Load-Bearing Vulnerability Panel */}
      {vulnerability && vulnerability.vulnerableTo.length > 0 && (
        <div className="border-t border-[var(--fw-border)] bg-[var(--fw-paper)]/65">
          <button
            type="button"
            onClick={onToggleExpand}
            data-testid={`toggle-vulnerability-${claim.id}`}
            className="w-full px-5 sm:px-6 py-3 flex items-center justify-between gap-2 text-xs font-medium text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]/60 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />
              <span>
                承重论据脆弱度分析（可被 {vulnerability.vulnerableTo.length}{' '}
                条上游论据影响 · 点击展开并一键模拟推翻）
              </span>
            </span>
            {isExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {isExpanded && (
            <div className="px-5 sm:px-6 pb-5 pt-1">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--fw-border)] text-[var(--fw-ink-muted)] text-left">
                      <th className="py-2 pr-3 font-medium">上游论据</th>
                      <th className="py-2 px-2 font-medium whitespace-nowrap">传导方式</th>
                      <th className="py-2 px-2 font-medium whitespace-nowrap">单独推翻影响</th>
                      <th className="py-2 pl-2 font-medium text-right whitespace-nowrap">
                        反事实沙盒
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--fw-border)]/70">
                    {vulnerability.vulnerableTo.map((entry) => {
                      const isRefuted = overrides[entry.evidenceId]?.status === 'refuted';
                      return (
                        <tr
                          key={entry.evidenceId}
                          className="hover:bg-[var(--fw-surface-alt)]/40"
                        >
                          <td className="py-2.5 pr-3">
                            <button
                              type="button"
                              onClick={() => onSelectNode(entry.evidenceId)}
                              className="text-left font-medium text-[var(--fw-ink)] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] hover:underline cursor-pointer"
                            >
                              {nodeTitleMap.get(entry.evidenceId) ?? entry.evidenceId}
                            </button>
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            {entry.viaRequires ? (
                              <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] dark:bg-[#991B1B]/28 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/40 font-semibold">
                                必要前提 · {entry.shortestPathLength}跳
                              </span>
                            ) : (
                              <span className="text-[var(--fw-ink-muted)] font-mono-tabular">
                                {entry.confidenceDelta > 0 ? '反证链路' : '佐证链路'} ·{' '}
                                {entry.shortestPathLength}跳
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap font-mono-tabular">
                            <span
                              className={`font-semibold ${
                                entry.causesCollapse
                                  ? 'text-[#991B1B] dark:text-[#F87171]'
                                  : entry.confidenceDelta > 0
                                    ? 'text-[#1E5631] dark:text-[#4ADE80]'
                                    : 'text-[#B45309] dark:text-[#FBBF24]'
                              }`}
                            >
                              {formatSignedDelta(entry.confidenceDelta)}
                            </span>
                            {entry.causesCollapse && (
                              <span className="ml-1.5 px-1.5 py-0.2 rounded bg-[#991B1B] text-[#FAF7F2] text-[10px]">
                                崩塌
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                onSetEvidenceStatus(
                                  entry.evidenceId,
                                  isRefuted ? null : 'refuted',
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                isRefuted
                                  ? 'bg-[var(--fw-surface)] border border-[var(--fw-border-strong)] text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]'
                                  : 'bg-[#FEF2F2] dark:bg-[#991B1B]/28 border border-[#F5C2C2] dark:border-[#F87171]/45 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B] hover:text-white'
                              }`}
                            >
                              {isRefuted ? (
                                <>
                                  <RotateCcw className="w-3 h-3" />
                                  <span>恢复</span>
                                </>
                              ) : (
                                <>
                                  <Flame className="w-3 h-3" />
                                  <span>假设推翻</span>
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
