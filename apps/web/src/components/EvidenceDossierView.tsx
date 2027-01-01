import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  BookMarked,
  ExternalLink,
  Flame,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type {
  CompiledEvent,
  EvidenceCategory,
  EvidenceStatus,
  ImpactReport,
  OverrideMap,
} from '@factwiki/schema';
import {
  EVIDENCE_CATEGORY_LABELS,
  EVIDENCE_STATUS_META,
  formatPct,
  getChallengeIssueUrl,
} from '../lib/labels';
import { EvidenceStatusBadge, SourceTierBadge } from './StatusBadge';
import { PublicRepoAction } from '@preview-controls';

interface EvidenceDossierViewProps {
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  onSelectNode: (nodeId: string) => void;
  onSetEvidenceStatus: (evidenceId: string, status: EvidenceStatus | null) => void;
}

type SortKey = 'blast' | 'confidence' | 'default';

export function EvidenceDossierView({
  compiled,
  overrides,
  impactReport,
  onSelectNode,
  onSetEvidenceStatus,
}: EvidenceDossierViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EvidenceStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EvidenceCategory>(
    'all',
  );
  const [sortBy, setSortBy] = useState<SortKey>('blast');

  const sourceMap = useMemo(
    () => new Map(compiled.sources.map((s) => [s.id, s])),
    [compiled.sources],
  );
  const claimMap = useMemo(
    () => new Map(compiled.claims.map((c) => [c.id, c])),
    [compiled.claims],
  );

  const filteredEvidence = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = compiled.evidence.filter((ev) => {
      const evalEv = impactReport.simulated.evidence[ev.id];
      const effStatus = evalEv?.effectiveStatus ?? ev.status;
      if (statusFilter !== 'all' && effStatus !== statusFilter) return false;
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (q) {
        const hay = [
          ev.id,
          ev.title,
          ev.summary,
          ev.detail,
          ev.originalQuote ?? '',
          ev.falsificationCriteria,
          ...ev.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'blast') {
      const rankIndex = new Map(
        compiled.fragility.keystoneRanking.map((id, i) => [id, i]),
      );
      return [...list].sort(
        (a, b) => (rankIndex.get(a.id) ?? 999) - (rankIndex.get(b.id) ?? 999),
      );
    }
    if (sortBy === 'confidence') {
      return [...list].sort((a, b) => {
        const ca = impactReport.simulated.evidence[a.id]?.effectiveConfidence ?? 0;
        const cb = impactReport.simulated.evidence[b.id]?.effectiveConfidence ?? 0;
        return cb - ca;
      });
    }
    return list;
  }, [
    compiled.evidence,
    compiled.fragility.keystoneRanking,
    impactReport.simulated.evidence,
    query,
    statusFilter,
    categoryFilter,
    sortBy,
  ]);

  return (
    <div className="space-y-10" data-testid="evidence-dossier-view">
      {/* Section 1: Atomic Evidence Dossier */}
      <section className="space-y-5">
        <div className="pb-2 border-b border-[var(--fw-border)]">
          <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
            完整原子论据档案（{compiled.evidence.length} 条）
          </h2>
          <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] mt-0.5">
            每条论据均公开原文引证、一手史料溯源与明确的「可证伪条件」。拨动任意论据右侧的「假设推翻」开关，顶部波及栏与全部结论即刻重算。
          </p>
        </div>

        {/* Search & Filter Controls */}
        <div className="archival-card rounded-xl p-4 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--fw-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="检索论据标题、原文引证、可证伪条件或标签…"
              data-testid="evidence-search-input"
              className="w-full pl-9 pr-3 py-2 rounded-lg text-sm bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none focus:border-[var(--fw-border-strong)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="按当前状态筛选论据"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | EvidenceStatus)
              }
              className="px-2.5 py-2 rounded-lg text-xs bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
            >
              <option value="all">全部状态</option>
              <option value="verified">已确证</option>
              <option value="probable">高度可信</option>
              <option value="contested">存疑争议</option>
              <option value="weakened">已被削弱</option>
              <option value="refuted">已被推翻</option>
            </select>

            <select
              aria-label="按论据类别筛选"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | EvidenceCategory)
              }
              className="px-2.5 py-2 rounded-lg text-xs bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
            >
              <option value="all">全部类别</option>
              {Object.entries(EVIDENCE_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]">
              <ArrowDownUp className="w-3.5 h-3.5 text-[var(--fw-ink-muted)]" />
              <select
                aria-label="论据排序方式"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="bg-transparent focus:outline-none text-[var(--fw-ink)]"
              >
                <option value="blast">按致死波及度排序</option>
                <option value="confidence">按当前置信度排序</option>
                <option value="default">按档案原序</option>
              </select>
            </div>
          </div>
        </div>

        {/* Evidence Cards */}
        {filteredEvidence.length === 0 ? (
          <div className="archival-card rounded-xl p-10 text-center text-sm text-[var(--fw-ink-muted)]">
            没有匹配当前检索条件的论据。
          </div>
        ) : (
          <div className="space-y-4">
            {filteredEvidence.map((ev) => {
              const evalEv = impactReport.simulated.evidence[ev.id];
              const blast = compiled.fragility.byEvidence[ev.id];
              const currentOverride = overrides[ev.id];
              const effectiveStatus = evalEv?.effectiveStatus ?? ev.status;
              const isRefuted = effectiveStatus === 'refuted';

              return (
                <article
                  key={ev.id}
                  data-testid={`evidence-card-${ev.id}`}
                  className={`archival-card rounded-xl p-5 sm:p-6 space-y-4 transition-all duration-200 ${
                    isRefuted
                      ? 'border-[#991B1B] dark:border-[#F87171] bg-[#FEF2F2]/40 dark:bg-[#991B1B]/12'
                      : currentOverride
                        ? 'border-[#B45309] dark:border-[#FBBF24]'
                        : ''
                  }`}
                >
                  {/* Top Bar: Metadata + Inline Refutation Switch */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <EvidenceStatusBadge
                          status={effectiveStatus}
                          overridden={Boolean(currentOverride)}
                          size="xs"
                        />
                        <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)]">
                          {EVIDENCE_CATEGORY_LABELS[ev.category]}
                        </span>
                        {ev.date && (
                          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                            {ev.date}
                          </span>
                        )}
                        {blast && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono-tabular font-semibold border ${
                              blast.collapsedConclusionIds.length > 0
                                ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/28 text-[#991B1B] dark:text-[#FCA5A5] border-[#F5C2C2] dark:border-[#F87171]/40'
                                : blast.isKeystone
                                  ? 'bg-[#FFFBEB] dark:bg-[#B45309]/22 text-[#B45309] dark:text-[#FBBF24] border-[#F4D58D] dark:border-[#FBBF24]/35'
                                  : 'bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] border-[var(--fw-border)]'
                            }`}
                          >
                            <Flame className="w-3 h-3" />
                            <span>
                              影响 {blast.affectedConclusionIds.length} 条结论
                              {blast.collapsedConclusionIds.length > 0
                                ? ` · 崩塌 ${blast.collapsedConclusionIds.length}`
                                : blast.maxConfidenceDrop > 0
                                  ? ` · 最大 -${blast.maxConfidenceDrop.toFixed(1)}%`
                                  : blast.maxConfidenceGain > 0
                                    ? ` · 复权 +${blast.maxConfidenceGain.toFixed(1)}%`
                                    : ''}
                            </span>
                          </span>
                        )}
                      </div>

                      <h3
                        className={`font-serif-editorial text-lg font-bold text-[var(--fw-ink)] leading-snug ${
                          isRefuted ? 'line-through decoration-[#991B1B]/75' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectNode(ev.id)}
                          className="text-left hover:text-[#991B1B] dark:hover:text-[#FCA5A5] cursor-pointer"
                        >
                          {ev.title}
                        </button>
                      </h3>
                    </div>

                    {/* Inline Refutation Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isRefuted}
                        data-testid={`refute-toggle-${ev.id}`}
                        onClick={() =>
                          onSetEvidenceStatus(
                            ev.id,
                            isRefuted ? (ev.status === 'refuted' ? 'verified' : null) : 'refuted',
                          )
                        }
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          isRefuted
                            ? 'bg-[#991B1B] text-[#FAF7F2] border-[#991B1B] shadow-xs'
                            : 'bg-[var(--fw-paper)] hover:bg-[#FEF2F2] dark:hover:bg-[#991B1B]/25 text-[#991B1B] dark:text-[#FCA5A5] border-[#F5C2C2] dark:border-[#F87171]/45'
                        }`}
                      >
                        <span
                          className={`w-7 h-4 rounded-full relative transition-colors inline-flex items-center ${
                            isRefuted
                              ? 'bg-[#FAF7F2]/30 justify-end'
                              : 'bg-[#991B1B]/20 dark:bg-[#F87171]/25 justify-start'
                          } p-0.5`}
                        >
                          <span className="w-3 h-3 rounded-full bg-current" />
                        </span>
                        <span>{isRefuted ? '已假设推翻' : '假设推翻'}</span>
                      </button>

                      {currentOverride && (
                        <button
                          type="button"
                          onClick={() => onSetEvidenceStatus(ev.id, null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] cursor-pointer"
                          title={`恢复原始状态（${EVIDENCE_STATUS_META[ev.status].label}）`}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>恢复</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Summary & Detail */}
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-[var(--fw-ink)] leading-relaxed">
                      {ev.summary}
                    </p>
                    <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                      {ev.detail}
                    </p>
                  </div>

                  {/* Original Quote & Translation */}
                  {(ev.originalQuote || ev.modernTranslation) && (
                    <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-3.5 space-y-2">
                      {ev.originalQuote && (
                        <blockquote className="font-serif-editorial text-sm text-[var(--fw-ink)] leading-relaxed border-l-2 border-[#1D4ED8] dark:border-[#60A5FA] pl-3">
                          「{ev.originalQuote}」
                        </blockquote>
                      )}
                      {ev.modernTranslation && (
                        <p className="text-xs text-[var(--fw-ink-secondary)] leading-relaxed pl-3.5">
                          <strong className="text-[var(--fw-ink)]">白话释义：</strong>
                          {ev.modernTranslation}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Explicit Falsification Criteria */}
                  <div className="rounded-lg border border-[#F4D58D] dark:border-[#FBBF24]/35 bg-[#FFFBEB]/75 dark:bg-[#B45309]/14 px-3.5 py-2.5 text-xs space-y-1">
                    <div className="font-semibold text-[#B45309] dark:text-[#FBBF24] inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>可证伪条件（推翻门槛）</span>
                    </div>
                    <p className="text-[var(--fw-ink)] leading-relaxed">
                      {ev.falsificationCriteria}
                    </p>
                  </div>

                  {/* Footer: Sources, Confidence, Affected Conclusions, Challenge Link */}
                  <div className="pt-3 border-t border-[var(--fw-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[var(--fw-ink-muted)]">出处：</span>
                      {ev.sourceIds.map((srcId) => {
                        const src = sourceMap.get(srcId);
                        return (
                          <a
                            key={srcId}
                            href={`#source-${srcId}`}
                            onClick={(e) => {
                              e.preventDefault();
                              document
                                .getElementById(`source-${srcId}`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }}
                            className="px-2 py-0.5 rounded bg-[#EFF6FF] dark:bg-[#1D4ED8]/20 text-[#1D4ED8] dark:text-[#60A5FA] border border-[#BFDBFE] dark:border-[#60A5FA]/30 hover:underline"
                          >
                            {src?.title ?? srcId}
                          </a>
                        );
                      })}
                      {blast && blast.affectedConclusionIds.length > 0 && (
                        <span className="text-[var(--fw-ink-muted)] ml-1">
                          · 影响：
                          {blast.affectedConclusionIds
                            .slice(0, 2)
                            .map((cid) => claimMap.get(cid)?.title ?? cid)
                            .join('、')}
                          {blast.affectedConclusionIds.length > 2 ? ' 等' : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 font-mono-tabular">
                      <span className="text-[var(--fw-ink-muted)]">
                        有效强度{' '}
                        <strong className="text-[var(--fw-ink)]">
                          {formatPct(evalEv?.effectiveConfidence ?? ev.baseConfidence)}
                        </strong>
                      </span>
                      <PublicRepoAction
                        href={getChallengeIssueUrl(compiled.event.title, ev.title)}
                        actionKind="challenge"
                        testId={`link-challenge-${ev.id}`}
                        className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                      >
                        <span>质疑此论据</span>
                        <ExternalLink className="w-3 h-3" />
                      </PublicRepoAction>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Primary Sources Bibliography */}
      <section className="space-y-4">
        <div className="pb-2 border-b border-[var(--fw-border)] flex items-center gap-2">
          <BookMarked className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <div>
            <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
              一手史料与文献索引（{compiled.sources.length} 部）
            </h2>
            <p className="text-xs text-[var(--fw-ink-secondary)]">
              所有史料均标明版本馆藏、可靠性评估与已知史料偏见（Bias Note）
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {compiled.sources.map((src) => (
            <article
              key={src.id}
              id={`source-${src.id}`}
              className="archival-card rounded-xl p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-serif-editorial text-base font-bold text-[var(--fw-ink)]">
                  {src.title}
                </h3>
                <SourceTierBadge tier={src.tier} />
              </div>

              <div className="text-xs text-[var(--fw-ink-secondary)] flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{src.author}</span>
                <span>·</span>
                <span className="font-mono-tabular">{src.year}</span>
                <span>·</span>
                <span>{src.archiveOrCitation}</span>
              </div>

              {/* Reliability Bar */}
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--fw-ink-muted)] shrink-0">史源可靠度</span>
                <div className="flex-1 h-1.5 rounded-full bg-[var(--fw-surface-alt)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8] dark:bg-[#60A5FA]"
                    style={{ width: `${Math.round(src.reliability * 100)}%` }}
                  />
                </div>
                <span className="font-mono-tabular font-semibold text-[var(--fw-ink)]">
                  {Math.round(src.reliability * 100)}%
                </span>
              </div>

              <p className="text-xs text-[var(--fw-ink-secondary)] bg-[var(--fw-paper)] border border-[var(--fw-border)] rounded-lg px-3 py-2 leading-relaxed">
                <strong className="text-[var(--fw-ink)]">已知史料偏见：</strong>
                {src.biasNote}
              </p>

              {src.excerpt && (
                <blockquote className="font-serif-editorial text-xs text-[var(--fw-ink-muted)] border-l-2 border-[var(--fw-border-strong)] pl-2.5 italic">
                  「{src.excerpt}」
                </blockquote>
              )}

              {src.url && (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                >
                  <span>查看外部典籍 / 档案链接</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
