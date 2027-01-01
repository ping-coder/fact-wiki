import {
  AlertOctagon,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ExternalLink,
  Flame,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  ArgumentEdge,
  ClaimNode,
  CompiledEvent,
  EvidenceItem,
  EvidenceStatus,
  ImpactReport,
  OverrideMap,
  Source,
} from '@factwiki/schema';
import {
  EVIDENCE_CATEGORY_LABELS,
  EVIDENCE_STATUS_META,
  formatPct,
  formatSignedDelta,
  getChallengeIssueUrl,
} from '../lib/labels';
import {
  ClaimStatusBadge,
  ConfidenceMeter,
  EvidenceStatusBadge,
  RelationBadge,
  SourceTierBadge,
} from './StatusBadge';
import { PublicRepoAction } from '@preview-controls';

interface NodeInspectorDrawerProps {
  compiled: CompiledEvent;
  selectedNodeId: string | null;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onSetEvidenceStatus: (evidenceId: string, status: EvidenceStatus | null) => void;
}

export function NodeInspectorDrawer({
  compiled,
  selectedNodeId,
  overrides,
  impactReport,
  onClose,
  onSelectNode,
  onSetEvidenceStatus,
}: NodeInspectorDrawerProps) {
  if (!selectedNodeId) return null;

  const evidenceItem: EvidenceItem | undefined = compiled.evidence.find(
    (e) => e.id === selectedNodeId,
  );
  const claimItem: ClaimNode | undefined = compiled.claims.find(
    (c) => c.id === selectedNodeId,
  );

  if (!evidenceItem && !claimItem) return null;

  const sourceMap = new Map<string, Source>(compiled.sources.map((s) => [s.id, s]));
  const nodeTitleMap = new Map<string, string>([
    ...compiled.evidence.map((e) => [e.id, e.title] as const),
    ...compiled.claims.map((c) => [c.id, c.title] as const),
  ]);

  const incomingEdges: ArgumentEdge[] = compiled.arguments.filter(
    (a) => a.toId === selectedNodeId,
  );
  const outgoingEdges: ArgumentEdge[] = compiled.arguments.filter(
    (a) => a.fromId === selectedNodeId,
  );

  return (
    <div
      data-testid="node-inspector-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-black/35 dark:bg-black/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-label="节点详情与反事实沙盒检视器"
        className="w-full max-w-lg h-full bg-[var(--fw-surface)] border-l border-[var(--fw-border-strong)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--fw-border)] flex items-start justify-between gap-3 bg-[var(--fw-paper)]">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--fw-ink-muted)]">
              <span>
                {evidenceItem
                  ? '原子论据节点 · Evidence'
                  : claimItem?.layer === 'conclusion'
                    ? '核心史学结论 · Conclusion'
                    : '中间推论节点 · Sub-Claim'}
              </span>
              <span>·</span>
              <span className="truncate">{selectedNodeId}</span>
            </div>
            <h3 className="font-serif-editorial text-lg font-bold text-[var(--fw-ink)] leading-snug">
              {evidenceItem?.title ?? claimItem?.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭节点检视面板"
            data-testid="close-inspector"
            className="p-1.5 rounded-md hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-muted)] hover:text-[var(--fw-ink)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {evidenceItem && (
            <EvidenceInspectorBody
              compiled={compiled}
              evidence={evidenceItem}
              overrides={overrides}
              impactReport={impactReport}
              sourceMap={sourceMap}
              outgoingEdges={outgoingEdges}
              nodeTitleMap={nodeTitleMap}
              onSelectNode={onSelectNode}
              onSetEvidenceStatus={onSetEvidenceStatus}
            />
          )}

          {claimItem && (
            <ClaimInspectorBody
              claim={claimItem}
              impactReport={impactReport}
              incomingEdges={incomingEdges}
              outgoingEdges={outgoingEdges}
              nodeTitleMap={nodeTitleMap}
              onSelectNode={onSelectNode}
            />
          )}
        </div>
      </aside>
    </div>
  );
}

function EvidenceInspectorBody({
  compiled,
  evidence,
  overrides,
  impactReport,
  sourceMap,
  outgoingEdges,
  nodeTitleMap,
  onSelectNode,
  onSetEvidenceStatus,
}: {
  compiled: CompiledEvent;
  evidence: EvidenceItem;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  sourceMap: Map<string, Source>;
  outgoingEdges: ArgumentEdge[];
  nodeTitleMap: Map<string, string>;
  onSelectNode: (id: string) => void;
  onSetEvidenceStatus: (id: string, status: EvidenceStatus | null) => void;
}) {
  const evalEv = impactReport.simulated.evidence[evidence.id];
  const blast = compiled.fragility.byEvidence[evidence.id];
  const currentOverride = overrides[evidence.id];
  const effectiveStatus = evalEv?.effectiveStatus ?? evidence.status;
  const effectiveConf = evalEv?.effectiveConfidence ?? evidence.baseConfidence;

  return (
    <>
      {/* Live Refutation Sandbox Action Panel */}
      <div className="rounded-xl border-2 border-[#F5C2C2] dark:border-[#F87171]/40 bg-[#FEF2F2]/60 dark:bg-[#991B1B]/16 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
            <Flame className="w-4 h-4" />
            <span>反事实推翻实验控制</span>
          </div>
          <EvidenceStatusBadge
            status={effectiveStatus}
            overridden={Boolean(currentOverride)}
            size="xs"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="inspector-btn-refute"
            onClick={() =>
              onSetEvidenceStatus(
                evidence.id,
                effectiveStatus === 'refuted' && currentOverride ? null : 'refuted',
              )
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              effectiveStatus === 'refuted'
                ? 'bg-[#991B1B] text-[#FAF7F2] ring-2 ring-[#991B1B]/40'
                : 'bg-[var(--fw-surface)] border border-[#F5C2C2] dark:border-[#F87171]/45 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B] hover:text-[#FAF7F2]'
            }`}
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            <span>假设推翻此论据</span>
          </button>

          <button
            type="button"
            data-testid="inspector-btn-contested"
            onClick={() => onSetEvidenceStatus(evidence.id, 'contested')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              effectiveStatus === 'contested' && currentOverride
                ? 'bg-[#B45309] text-white'
                : 'bg-[var(--fw-surface)] border border-[#F4D58D] dark:border-[#FBBF24]/40 text-[#B45309] dark:text-[#FBBF24] hover:bg-[#FFFBEB] dark:hover:bg-[#B45309]/25'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>设为存疑 (55%)</span>
          </button>

          {evidence.status !== 'verified' && (
            <button
              type="button"
              data-testid="inspector-btn-verify"
              onClick={() => onSetEvidenceStatus(evidence.id, 'verified')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                effectiveStatus === 'verified' && currentOverride
                  ? 'bg-[#1E5631] text-white'
                  : 'bg-[var(--fw-surface)] border border-[#B8DCC3] dark:border-[#4ADE80]/40 text-[#1E5631] dark:text-[#4ADE80] hover:bg-[#F0F7F2] dark:hover:bg-[#1E5631]/25'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>假设确证</span>
            </button>
          )}

          {currentOverride && (
            <button
              type="button"
              data-testid="inspector-btn-restore"
              onClick={() => onSetEvidenceStatus(evidence.id, null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--fw-surface)] border border-[var(--fw-border-strong)] text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>恢复原始状态（{EVIDENCE_STATUS_META[evidence.status].label}）</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-xs font-mono-tabular text-[var(--fw-ink-secondary)] pt-1 border-t border-[#F5C2C2]/50 dark:border-[#F87171]/20">
          <span>
            当前有效强度：<strong>{formatPct(effectiveConf)}</strong>（基础置信{' '}
            {evidence.baseConfidence}%）
          </span>
          {blast && (
            <span className="text-[#991B1B] dark:text-[#FCA5A5] font-semibold">
              {blast.collapsedConclusionIds.length > 0
                ? `推翻致 ${blast.collapsedConclusionIds.length} 结论崩塌`
                : `波及 ${blast.affectedConclusionIds.length} 项结论`}
            </span>
          )}
        </div>
      </div>

      {/* Summary & Detail */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fw-ink-muted)]">
          <span className="px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)]">
            {EVIDENCE_CATEGORY_LABELS[evidence.category]}
          </span>
          {evidence.date && (
            <span className="font-mono-tabular">{evidence.date}</span>
          )}
          {blast?.isKeystone && (
            <span className="px-2 py-0.5 rounded bg-[#FEF2F2] dark:bg-[#991B1B]/28 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/40 font-medium">
              承重关键论据 Keystone
            </span>
          )}
        </div>
        <p className="text-sm font-medium text-[var(--fw-ink)] leading-relaxed">
          {evidence.summary}
        </p>
        <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
          {evidence.detail}
        </p>
      </div>

      {/* Original Quote & Translation */}
      {(evidence.originalQuote || evidence.modernTranslation) && (
        <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-3.5 space-y-2">
          {evidence.originalQuote && (
            <blockquote className="font-serif-editorial text-sm text-[var(--fw-ink)] leading-relaxed border-l-2 border-[#1D4ED8] dark:border-[#60A5FA] pl-3">
              「{evidence.originalQuote}」
            </blockquote>
          )}
          {evidence.modernTranslation && (
            <p className="text-xs text-[var(--fw-ink-secondary)] leading-relaxed pl-3.5">
              <strong className="text-[var(--fw-ink)]">白话释义：</strong>
              {evidence.modernTranslation}
            </p>
          )}
        </div>
      )}

      {/* Falsification Criteria */}
      <div className="rounded-lg border border-[#F4D58D] dark:border-[#FBBF24]/35 bg-[#FFFBEB]/80 dark:bg-[#B45309]/15 p-3.5 space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>可证伪条件（如何推翻本条论据）</span>
        </div>
        <p className="text-xs sm:text-sm text-[var(--fw-ink)] leading-relaxed">
          {evidence.falsificationCriteria}
        </p>
      </div>

      {/* Outgoing Links */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--fw-ink-muted)]">
          直接导向的推论与结论（{outgoingEdges.length}）
        </h4>
        <div className="space-y-2">
          {outgoingEdges.map((edge) => (
            <button
              key={edge.id}
              type="button"
              onClick={() => onSelectNode(edge.toId)}
              className="w-full text-left rounded-lg border border-[var(--fw-border)] hover:border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)]/60 p-3 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <RelationBadge
                  relation={edge.relation}
                  weight={edge.weight}
                  broken={edge.relation === 'requires' && (evalEv?.isBroken ?? false)}
                />
                <ArrowRight className="w-3.5 h-3.5 text-[var(--fw-ink-muted)]" />
              </div>
              <div className="text-sm font-medium text-[var(--fw-ink)]">
                {nodeTitleMap.get(edge.toId) ?? edge.toId}
              </div>
              <p className="text-xs text-[var(--fw-ink-muted)] leading-relaxed">
                {edge.warrant}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Primary Sources */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--fw-ink-muted)] flex items-center gap-1.5">
          <BookMarked className="w-3.5 h-3.5" />
          <span>关联一手史料与文献（{evidence.sourceIds.length}）</span>
        </h4>
        <div className="space-y-2">
          {evidence.sourceIds.map((srcId) => {
            const src = sourceMap.get(srcId);
            if (!src) return null;
            return (
              <div
                key={srcId}
                className="rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-serif-editorial font-bold text-sm text-[var(--fw-ink)]">
                    {src.title}
                  </span>
                  <SourceTierBadge tier={src.tier} />
                </div>
                <div className="text-[var(--fw-ink-secondary)]">
                  {src.author} · {src.year} · {src.archiveOrCitation}
                </div>
                <p className="text-[var(--fw-ink-muted)] leading-relaxed">
                  <strong className="text-[var(--fw-ink-secondary)]">偏见说明：</strong>
                  {src.biasNote}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* GitHub Challenge CTA */}
      <div className="pt-2 border-t border-[var(--fw-border)]">
        <PublicRepoAction
          href={getChallengeIssueUrl(compiled.event.title, evidence.title)}
          actionKind="challenge"
          testId="inspector-link-challenge"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
        >
          <span>掌握更可靠的新史料？在 GitHub 提交对此条论据的正式质疑</span>
          <ExternalLink className="w-3 h-3" />
        </PublicRepoAction>
      </div>
    </>
  );
}

function ClaimInspectorBody({
  claim,
  impactReport,
  incomingEdges,
  outgoingEdges,
  nodeTitleMap,
  onSelectNode,
}: {
  claim: ClaimNode;
  impactReport: ImpactReport;
  incomingEdges: ArgumentEdge[];
  outgoingEdges: ArgumentEdge[];
  nodeTitleMap: Map<string, string>;
  onSelectNode: (id: string) => void;
}) {
  const simClaim = impactReport.simulated.claims[claim.id];
  const baseClaim = impactReport.baseline.claims[claim.id];
  const trace = impactReport.affectedClaims.find((t) => t.claimId === claim.id);

  return (
    <>
      {simClaim && (
        <div className="rounded-xl border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <ClaimStatusBadge status={simClaim.status} />
            {claim.consensusLabel && (
              <span className="text-xs text-[var(--fw-ink-muted)]">
                {claim.consensusLabel}
              </span>
            )}
          </div>

          <ConfidenceMeter
            value={simClaim.effectiveConfidence}
            baselineValue={baseClaim?.effectiveConfidence}
            status={simClaim.status}
          />

          {simClaim.brokenRequirementIds.length > 0 && (
            <div className="rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/28 border border-[#F5C2C2] dark:border-[#F87171]/40 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              <strong>必要前提断裂：</strong>
              {simClaim.brokenRequirementIds
                .map((id) => nodeTitleMap.get(id) ?? id)
                .join('、')}
              （结论强制崩塌，置信上限 ≤ 15%）
            </div>
          )}

          {/* Exact TMS formula components */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--fw-border)] text-xs font-mono-tabular">
            <div className="rounded bg-[var(--fw-surface)] border border-[var(--fw-border)] px-2.5 py-1.5">
              <div className="text-[10px] text-[var(--fw-ink-muted)]">正向基础 B_pos</div>
              <div className="font-semibold text-[var(--fw-ink)]">
                {(simClaim.positiveScore * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-[var(--fw-surface)] border border-[var(--fw-border)] px-2.5 py-1.5">
              <div className="text-[10px] text-[var(--fw-ink-muted)]">必要门控 G_req</div>
              <div className="font-semibold text-[var(--fw-ink)]">
                ×{simClaim.requiresGate.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-[var(--fw-surface)] border border-[var(--fw-border)] px-2.5 py-1.5">
              <div className="text-[10px] text-[var(--fw-ink-muted)]">反证衰减 F_defeat</div>
              <div className="font-semibold text-[var(--fw-ink)]">
                ×{simClaim.defeaterFactor.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-[var(--fw-surface)] border border-[var(--fw-border)] px-2.5 py-1.5">
              <div className="text-[10px] text-[var(--fw-ink-muted)]">边界限定 F_qual</div>
              <div className="font-semibold text-[var(--fw-ink)]">
                ×{simClaim.qualifierFactor.toFixed(3)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Statement & Detail */}
      <div className="space-y-2">
        <p className="font-serif-editorial text-base font-semibold text-[var(--fw-ink)] leading-relaxed">
          {claim.statement}
        </p>
        <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
          {claim.detail}
        </p>
        <p className="text-xs text-[var(--fw-ink-muted)] bg-[var(--fw-surface-alt)]/70 rounded-lg px-3 py-2">
          <strong className="text-[var(--fw-ink-secondary)]">举证与边界说明：</strong>
          {claim.priorNote}
        </p>
      </div>

      {/* Active Sandbox Propagation Trace */}
      {trace && trace.propagationPaths.length > 0 && (
        <div className="rounded-lg border border-[#F5C2C2] dark:border-[#F87171]/35 bg-[#FEF2F2]/60 dark:bg-[#991B1B]/16 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-[#991B1B] dark:text-[#FCA5A5]">
              当前沙盒传导路径（{trace.propagationPaths.length}）
            </span>
            <span className="font-mono-tabular">
              {formatSignedDelta(trace.confidenceDelta)}
            </span>
          </div>
          <div className="space-y-1.5">
            {trace.propagationPaths.map((p, idx) => (
              <div
                key={`${p.sourceEvidenceId}-${idx}`}
                className="text-xs flex flex-wrap items-center gap-1 leading-relaxed"
              >
                {p.nodeIds.map((nid, stepIdx) => (
                  <span key={`${nid}-${stepIdx}`} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectNode(nid)}
                      className="underline decoration-dotted hover:text-[#991B1B] dark:hover:text-[#FCA5A5] cursor-pointer text-left"
                    >
                      {nodeTitleMap.get(nid) ?? nid}
                    </button>
                    {stepIdx < p.relations.length && (
                      <span className="font-mono-tabular text-[10px] px-1 rounded bg-[var(--fw-surface)] border border-[var(--fw-border)]">
                        --{p.relations[stepIdx]}→
                      </span>
                    )}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incoming Premises */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--fw-ink-muted)]">
          直接上游论据与前提（{incomingEdges.length}）— 点击跳转并可推翻
        </h4>
        <div className="space-y-2">
          {incomingEdges.map((edge) => {
            const contrib = simClaim?.incomingContributions.find(
              (c) => c.argumentId === edge.id,
            );
            return (
              <button
                key={edge.id}
                type="button"
                onClick={() => onSelectNode(edge.fromId)}
                className="w-full text-left rounded-lg border border-[var(--fw-border)] hover:border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)]/60 p-3 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <RelationBadge
                    relation={edge.relation}
                    weight={edge.weight}
                    broken={edge.relation === 'requires' && (contrib?.premiseBroken ?? false)}
                  />
                  {contrib && (
                    <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                      前件强度 {formatPct(contrib.premiseStrength * 100)}
                    </span>
                  )}
                </div>
                <div className="text-sm font-medium text-[var(--fw-ink)]">
                  {nodeTitleMap.get(edge.fromId) ?? edge.fromId}
                </div>
                <p className="text-xs text-[var(--fw-ink-muted)] leading-relaxed">
                  {edge.warrant}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Outgoing Links (for sub_claims) */}
      {outgoingEdges.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--fw-ink-muted)]">
            下游导向结论（{outgoingEdges.length}）
          </h4>
          <div className="space-y-2">
            {outgoingEdges.map((edge) => (
              <button
                key={edge.id}
                type="button"
                onClick={() => onSelectNode(edge.toId)}
                className="w-full text-left rounded-lg border border-[var(--fw-border)] hover:border-[var(--fw-border-strong)] bg-[var(--fw-paper)] p-3 transition-colors cursor-pointer space-y-1"
              >
                <RelationBadge relation={edge.relation} weight={edge.weight} />
                <div className="text-sm font-medium text-[var(--fw-ink)]">
                  {nodeTitleMap.get(edge.toId) ?? edge.toId}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
