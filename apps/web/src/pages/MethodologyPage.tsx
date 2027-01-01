import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  BookOpen,
  ExternalLink,
  GitPullRequest,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { simulateOverrides } from '@factwiki/engine';
import {
  TMS_CONSTANTS,
  type EventData,
  type EvidenceStatus,
  type OverrideMap,
} from '@factwiki/schema';
import {
  EVIDENCE_STATUS_META,
  RELATION_META,
  formatPct,
  formatSignedDelta,
} from '../lib/labels';
import {
  ClaimStatusBadge,
  ConfidenceMeter,
  RelationBadge,
} from '../components/StatusBadge';
import { PublicRepoAction } from '@preview-controls';

/**
 * Self-contained miniature historical syllogism powered by the REAL
 * @factwiki/engine to transparently demonstrate all 4 edge types:
 * requires (collapse), supports (monotonic drop), contradicts (reinstatement),
 * and qualifies (scope attenuation).
 */
const PLAYGROUND_EVENT: EventData = {
  event: {
    id: 'tms-playground',
    title: '微型考证演算模型：古碑纪年真伪判断',
    subtitle: '用于实时演示 requires / supports / contradicts / qualifies 四类因果传导的透明教学图谱',
    dateDisplay: '教学演算模型',
    startYear: 2026,
    era: 'contemporary',
    region: '方法论实验室',
    category: 'archaeological_dating',
    summary: '演示单条论据变动如何沿有向无环图逐层重算中间推论与核心结论。',
    coreQuestion: '该出土石碑是否确系某王朝原刻？',
    tags: ['方法论'],
    lastUpdated: '2026-01-01',
  },
  sources: [
    {
      id: 'src-lab',
      title: '模拟考古发掘简报',
      author: '史鉴方法论实验室',
      year: '2026',
      tier: 'archaeological',
      archiveOrCitation: 'Lab Model #1',
      reliability: 0.9,
      biasNote: '教学演示用合成案例。',
    },
  ],
  evidence: [
    {
      id: 'ev-stratigraphy',
      title: '地层考古确认石碑出土于未经扰动的唐代灰坑（必要前提 requires）',
      summary: '若地层实系后世翻动填土，石碑原刻断代根基立即崩塌。',
      detail: '地层学是判断出土文物年代下限的必要物理前提。',
      sourceIds: ['src-lab'],
      status: 'verified',
      baseConfidence: 95,
      category: 'archaeological',
      falsificationCriteria: '复核发掘探方剖面图发现近代扰动沟或晚近伴出陶瓷片。',
      tags: ['必要前提'],
    },
    {
      id: 'ev-calligraphy',
      title: '碑文避讳字与官职全称完全吻合当时制式（佐证支持 supports）',
      summary: '正史职官表与同时代墓志形成交叉佐证。',
      detail: '避讳与官制细节难以由后人无破绽伪造。',
      sourceIds: ['src-lab'],
      status: 'verified',
      baseConfidence: 90,
      category: 'documentary',
      falsificationCriteria: '发现碑文出现早于其建置年份的官名或错误避讳。',
      tags: ['佐证'],
    },
    {
      id: 'ev-antiquarian-doubt',
      title: '清代金石学家曾怀疑碑阴题记笔法偏晚（反证削弱 contradicts）',
      summary: '一条处于活跃状态的反证，拉低结论置信度；若被推翻，结论立刻复权！',
      detail: '用于演示推翻反证后的「去反驳复权（Reinstatement）」效应。',
      sourceIds: ['src-lab'],
      status: 'contested',
      baseConfidence: 82,
      category: 'historiographical',
      falsificationCriteria: '高清显微拓片证明清人所见系后代重描墨拓而非原石刻痕。',
      tags: ['反证'],
    },
    {
      id: 'ev-weathering',
      title: '碑额局部风化导致两字漫漶需据上下文补释（边界限定 qualifies）',
      summary: '对结论适用范围作出温和限定，动摇时轻微衰减。',
      detail: '局部缺字不影响整体断代，但限定逐字释读精度。',
      sourceIds: ['src-lab'],
      status: 'probable',
      baseConfidence: 85,
      category: 'archaeological',
      falsificationCriteria: '多光谱扫描显示漫漶处残笔与补释字形明显不符。',
      tags: ['限定'],
    },
  ],
  claims: [
    {
      id: 'sc-authenticity',
      title: '石碑物理断代与文本制式自洽',
      statement: '考古地层与文献避讳共同支持该碑属于同时代原生遗存。',
      detail: '作为承接底层证据与终局结论的中间推论层。',
      layer: 'sub_claim',
      priorNote: '必要前提地层学一旦被推翻，本中间推论将先崩塌并触发多米诺传导。',
      tags: ['中间推论'],
    },
    {
      id: 'cl-original-stele',
      title: '核心结论：该石碑确系当朝原刻真品',
      statement: '综合地层、制度佐证与金石质疑，可判定该石碑为当朝原刻。',
      detail: '实时展示 B_pos、G_req、F_defeat、F_qual 四项因子乘积结果。',
      layer: 'conclusion',
      priorNote: '依赖于中间推论「物理断代与文本制式自洽」，并受清代质疑反证制约。',
      tags: ['核心结论'],
    },
  ],
  arguments: [
    {
      id: 'arg-1',
      fromId: 'ev-stratigraphy',
      toId: 'sc-authenticity',
      relation: 'requires',
      weight: 0.95,
      warrant: '未经扰动的原生地层是出土碑刻断代的必要前提。',
    },
    {
      id: 'arg-2',
      fromId: 'ev-calligraphy',
      toId: 'sc-authenticity',
      relation: 'supports',
      weight: 0.85,
      warrant: '避讳与官制细节构成独立的文献佐证。',
    },
    {
      id: 'arg-3',
      fromId: 'sc-authenticity',
      toId: 'cl-original-stele',
      relation: 'requires',
      weight: 0.95,
      warrant: '原刻结论必须以物理断代与制式自洽为必要前提（多跳多米诺传导）。',
    },
    {
      id: 'arg-4',
      fromId: 'ev-antiquarian-doubt',
      toId: 'cl-original-stele',
      relation: 'contradicts',
      weight: 0.8,
      warrant: '清代金石质疑构成直接反证；推翻此反证将触发结论复权。',
    },
    {
      id: 'arg-5',
      fromId: 'ev-weathering',
      toId: 'cl-original-stele',
      relation: 'qualifies',
      weight: 0.65,
      warrant: '局部风化限定碑文逐字释读边界。',
    },
  ],
  timeline: [
    {
      id: 'tl-1',
      dateDisplay: '发掘阶段',
      sortKey: '01',
      title: '地层出土与铭文录释',
      summary: '完整记录出土层位与铭文状态。',
      phase: '实验室模型',
      evidenceIds: ['ev-stratigraphy'],
      claimIds: ['cl-original-stele'],
    },
  ],
  perspectives: [
    {
      id: 'persp-1',
      school: '原刻确认派',
      summary: '依据地层与官制判定为原刻。',
      proponents: ['演示模型'],
      reliesOnEvidenceIds: ['ev-stratigraphy', 'ev-calligraphy'],
      challengedByEvidenceIds: ['ev-antiquarian-doubt'],
      supportedClaimIds: ['cl-original-stele'],
    },
  ],
};

const PLAYGROUND_STATUSES: EvidenceStatus[] = [
  'verified',
  'probable',
  'contested',
  'weakened',
  'refuted',
];

export function MethodologyPage() {
  const [overrides, setOverrides] = useState<OverrideMap>({});

  useEffect(() => {
    document.title = '方法论与演算 · 史鉴 FactWiki';
  }, []);

  const report = useMemo(
    () => simulateOverrides(PLAYGROUND_EVENT, overrides),
    [overrides],
  );

  const subEval = report.simulated.claims['sc-authenticity'];
  const baseSubEval = report.baseline.claims['sc-authenticity'];
  const conclEval = report.simulated.claims['cl-original-stele'];
  const baseConclEval = report.baseline.claims['cl-original-stele'];
  const conclTrace = report.affectedConclusions.find(
    (t) => t.claimId === 'cl-original-stele',
  );

  const hasOverrides = Object.keys(overrides).length > 0;

  const setEvidenceStatus = (evId: string, status: EvidenceStatus) => {
    const orig = PLAYGROUND_EVENT.evidence.find((e) => e.id === evId);
    setOverrides((prev) => {
      const next: OverrideMap = { ...prev };
      if (orig && orig.status === status) {
        delete next[evId];
      } else {
        next[evId] = { status };
      }
      return next;
    });
  };

  return (
    <div
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-12"
      data-testid="methodology-page"
    >
      {/* Header */}
      <header className="space-y-3 border-b border-[var(--fw-border)] pb-8">
        <div className="inline-flex items-center gap-1.5 text-xs font-mono-tabular uppercase tracking-wider text-[#991B1B] dark:text-[#FCA5A5]">
          <BookOpen className="w-3.5 h-3.5" />
          <span>Formal Epistemic Methodology · 史实真理维护系统</span>
        </div>
        <h1 className="font-serif-editorial text-3xl sm:text-4xl font-bold text-[var(--fw-ink)]">
          方法论、传播数学与实时交互演算场
        </h1>
        <p className="text-sm sm:text-base text-[var(--fw-ink-secondary)] leading-relaxed max-w-3xl">
          史鉴 FactWiki 拒绝「人工手写结论百分比」的黑箱模式。每项史学结论的可信度与状态，均由零副作用的纯函数引擎{' '}
          <code className="font-mono-tabular px-1.5 py-0.5 rounded bg-[var(--fw-surface-alt)]">
            @factwiki/engine
          </code>{' '}
          在构建期（CLI 校验）与浏览期（浏览器沙盒）执行完全一致的拓扑传播公式计算得出。
        </p>
      </header>

      {/* Interactive Mini-Graph TMS Playground */}
      <section className="space-y-4" data-testid="tms-playground">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-editorial text-2xl font-bold text-[var(--fw-ink)]">
              一、交互式 TMS 实时演算场（真引擎驱动）
            </h2>
            <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] mt-0.5">
              切换下方 4 条模拟论据的状态——尝试<strong>推翻「必要前提」</strong>看多米诺崩塌，或<strong>推翻「清代反证」</strong>看结论立即复权！
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setOverrides({ 'ev-stratigraphy': { status: 'refuted' } })
              }
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF7F2] cursor-pointer"
            >
              演示：推翻必要前提（崩塌）
            </button>
            <button
              type="button"
              onClick={() =>
                setOverrides({ 'ev-antiquarian-doubt': { status: 'refuted' } })
              }
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#1E5631] hover:bg-[#164226] text-[#FAF7F2] cursor-pointer"
            >
              演示：推翻反证（复权）
            </button>
            <button
              type="button"
              onClick={() => setOverrides({})}
              disabled={!hasOverrides}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重置</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: 4 Interactive Evidence Controls */}
          <div className="lg:col-span-7 space-y-3">
            {PLAYGROUND_EVENT.evidence.map((ev) => {
              const evalEv = report.simulated.evidence[ev.id];
              const edge = PLAYGROUND_EVENT.arguments.find(
                (a) => a.fromId === ev.id,
              );
              const effStatus = evalEv?.effectiveStatus ?? ev.status;
              return (
                <div
                  key={ev.id}
                  className={`archival-card rounded-xl p-4 space-y-2.5 ${
                    effStatus === 'refuted'
                      ? 'border-[#991B1B] dark:border-[#F87171] bg-[#FEF2F2]/40 dark:bg-[#991B1B]/14'
                      : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {edge && (
                        <RelationBadge
                          relation={edge.relation}
                          weight={edge.weight}
                          broken={
                            edge.relation === 'requires' &&
                            (evalEv?.isBroken ?? false)
                          }
                        />
                      )}
                      <span className="font-mono-tabular text-xs text-[var(--fw-ink-muted)]">
                        有效强度 {formatPct(evalEv?.effectiveConfidence ?? 0)}
                      </span>
                    </div>
                  </div>
                  <div className="font-medium text-sm text-[var(--fw-ink)]">
                    {ev.title}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PLAYGROUND_STATUSES.map((st) => {
                      const active = effStatus === st;
                      const meta = EVIDENCE_STATUS_META[st];
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setEvidenceStatus(ev.id, st)}
                          className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass} font-semibold ring-1 ring-current/30`
                              : 'bg-[var(--fw-paper)] border-[var(--fw-border)] text-[var(--fw-ink-muted)] hover:text-[var(--fw-ink)]'
                          }`}
                        >
                          {meta.label} ({Math.round(meta.multiplier * 100)}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Live Sub-Claim + Conclusion Readout */}
          <div className="lg:col-span-5 space-y-4">
            {subEval && baseSubEval && (
              <div className="archival-card rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono-tabular uppercase text-[var(--fw-ink-muted)]">
                    中间推论 · Sub-Claim
                  </span>
                  <ClaimStatusBadge status={subEval.status} size="xs" />
                </div>
                <div className="font-serif-editorial font-bold text-base text-[var(--fw-ink)]">
                  石碑物理断代与文本制式自洽
                </div>
                <ConfidenceMeter
                  value={subEval.effectiveConfidence}
                  baselineValue={hasOverrides ? baseSubEval.effectiveConfidence : undefined}
                  status={subEval.status}
                  compact
                />
                <div className="text-[11px] font-mono-tabular text-[var(--fw-ink-muted)] flex flex-wrap gap-x-3 gap-y-1">
                  <span>B_pos={(subEval.positiveScore * 100).toFixed(1)}%</span>
                  <span>G_req={subEval.requiresGate.toFixed(3)}</span>
                </div>
              </div>
            )}

            {conclEval && baseConclEval && (
              <div
                data-testid="playground-conclusion"
                className={`archival-card rounded-xl p-5 space-y-3.5 border-2 ${
                  conclEval.status === 'collapsed'
                    ? 'border-[#991B1B] dark:border-[#F87171]'
                    : conclTrace?.isReinstatement
                      ? 'border-[#1E5631] dark:border-[#4ADE80]'
                      : 'border-[var(--fw-border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-mono-tabular uppercase text-[var(--fw-ink-muted)]">
                    核心结论 · Conclusion
                  </span>
                  <div className="flex items-center gap-1.5">
                    <ClaimStatusBadge status={conclEval.status} />
                    {conclTrace && hasOverrides && (
                      <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-[var(--fw-surface-alt)]">
                        {formatSignedDelta(conclTrace.confidenceDelta)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="font-serif-editorial font-bold text-lg text-[var(--fw-ink)]">
                  该石碑确系当朝原刻真品
                </div>

                <ConfidenceMeter
                  value={conclEval.effectiveConfidence}
                  baselineValue={
                    hasOverrides ? baseConclEval.effectiveConfidence : undefined
                  }
                  status={conclEval.status}
                />

                {conclEval.brokenRequirementIds.length > 0 && (
                  <div className="rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/28 border border-[#F5C2C2] dark:border-[#F87171]/40 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2">
                    <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      上游必要前提断裂触发多米诺崩塌：置信度强制乘以{' '}
                      <code className="font-mono-tabular">0.15</code>（≤ 15% 上限）。
                    </span>
                  </div>
                )}

                {conclTrace?.isReinstatement && (
                  <div className="rounded-lg bg-[#F0F7F2] dark:bg-[#1E5631]/25 border border-[#B8DCC3] dark:border-[#4ADE80]/35 px-3 py-2 text-xs text-[#1E5631] dark:text-[#4ADE80] flex items-start gap-2">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      反证被推翻（F_defeat 回升至 1.000），结论成功触发「去反驳复权」！
                    </span>
                  </div>
                )}

                {/* 4 Live Factor Boxes */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--fw-border)] text-xs font-mono-tabular">
                  <div className="rounded bg-[var(--fw-paper)] border border-[var(--fw-border)] p-2">
                    <div className="text-[10px] text-[var(--fw-ink-muted)]">正向基础 B_pos</div>
                    <div className="font-bold">
                      {(conclEval.positiveScore * 100).toFixed(2)}%
                    </div>
                  </div>
                  <div className="rounded bg-[var(--fw-paper)] border border-[var(--fw-border)] p-2">
                    <div className="text-[10px] text-[var(--fw-ink-muted)]">必要门控 G_req</div>
                    <div className="font-bold">×{conclEval.requiresGate.toFixed(3)}</div>
                  </div>
                  <div className="rounded bg-[var(--fw-paper)] border border-[var(--fw-border)] p-2">
                    <div className="text-[10px] text-[var(--fw-ink-muted)]">反证衰减 F_defeat</div>
                    <div className="font-bold">×{conclEval.defeaterFactor.toFixed(3)}</div>
                  </div>
                  <div className="rounded bg-[var(--fw-paper)] border border-[var(--fw-border)] p-2">
                    <div className="text-[10px] text-[var(--fw-ink-muted)]">边界限定 F_qual</div>
                    <div className="font-bold">×{conclEval.qualifierFactor.toFixed(3)}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Four Edge Relations & Formal Propagation Equations */}
      <section className="space-y-6">
        <h2 className="font-serif-editorial text-2xl font-bold text-[var(--fw-ink)] border-b border-[var(--fw-border)] pb-2">
          二、四类有向边语义与严格传播公式
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['requires', 'supports', 'contradicts', 'qualifies'] as const).map(
            (rel) => {
              const meta = RELATION_META[rel];
              return (
                <div key={rel} className="archival-card rounded-xl p-5 space-y-2">
                  <RelationBadge relation={rel} />
                  <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                    {meta.description}
                  </p>
                </div>
              );
            },
          )}
        </div>

        <div className="archival-card rounded-xl p-6 space-y-4 text-sm">
          <h3 className="font-serif-editorial text-lg font-bold text-[var(--fw-ink)]">
            核心数学保证（严格单调性与零饱和）
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono-tabular text-xs">
            <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
              <div className="font-sans font-semibold text-[var(--fw-ink)]">
                1. 零饱和正向聚合（Positive Mass Blend）
              </div>
              <p className="text-[#1E5631] dark:text-[#4ADE80]">
                B_pos = {TMS_CONSTANTS.POSITIVE_RELATIVE_ALPHA} · (M+ / W+) +{' '}
                {(1 - TMS_CONSTANTS.POSITIVE_RELATIVE_ALPHA).toFixed(2)} · (M+ / (M+ +{' '}
                {TMS_CONSTANTS.POSITIVE_HALF_SATURATION_K}))
              </p>
              <p className="font-sans text-[var(--fw-ink-muted)] leading-relaxed">
                相比朴素 Noisy-OR 在多条佐证下饱和至 100% 导致推翻失灵，混合公式的导数恒大于 α/W+ &gt; 0，保证推翻任一条佐证必然可见降低结论置信度。
              </p>
            </div>

            <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
              <div className="font-sans font-semibold text-[var(--fw-ink)]">
                2. 必要前提平滑门控与崩塌上限
              </div>
              <p className="text-[#991B1B] dark:text-[#FCA5A5]">
                G_req = ∏ ({TMS_CONSTANTS.REQUIRES_INTACT_FLOOR} +{' '}
                {(1 - TMS_CONSTANTS.REQUIRES_INTACT_FLOOR).toFixed(2)} · s(u)^({TMS_CONSTANTS.REQUIRES_DEGRADATION_EXPONENT} · w))
                <br />
                若 k ≥ 1 必要前提断裂：score = {TMS_CONSTANTS.COLLAPSE_CAP} ·{' '}
                {TMS_CONSTANTS.COLLAPSE_ADDITIONAL_DECAY}^(k-1) · rawScore ≤ 15%
              </p>
              <p className="font-sans text-[var(--fw-ink-muted)] leading-relaxed">
                未断裂前提设下界 {TMS_CONSTANTS.REQUIRES_INTACT_FLOOR} ≥ max({TMS_CONSTANTS.COLLAPSE_CAP}, {TMS_CONSTANTS.COLLAPSE_ADDITIONAL_DECAY})，无条件保证推翻任一必要前提必使置信度严格下降并强制崩塌（status = collapsed）。
              </p>
            </div>

            <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
              <div className="font-sans font-semibold text-[var(--fw-ink)]">
                3. 反证衰减与去反驳复权（Defeater & Reinstatement）
              </div>
              <p className="text-[#B45309] dark:text-[#FBBF24]">
                F_defeat = 1 / (1 + {TMS_CONSTANTS.DEFEATER_BETA} · M-)
              </p>
              <p className="font-sans text-[var(--fw-ink-muted)] leading-relaxed">
                活跃反证压低置信度；一旦该反证自身在沙盒或新史料 PR 中被推翻，M- 归零、F_defeat 回到 1.0，结论自动复权回升。
              </p>
            </div>

            <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
              <div className="font-sans font-semibold text-[var(--fw-ink)]">
                4. CI 严格推翻影响不变式（Strict Impact Invariant）
              </div>
              <p className="text-[#1D4ED8] dark:text-[#60A5FA]">
                ∀ 未推翻论据 e → 可达结论 c：|Δconf(c)| ≥ 0.01% 或 status 改变
              </p>
              <p className="font-sans text-[var(--fw-ink-muted)] leading-relaxed">
                每次 GitHub PR 合并前，
                <code className="font-mono-tabular px-1 py-0.2 rounded bg-[var(--fw-surface-alt)]">
                  factwiki validate
                </code>{' '}
                都会穷举模拟推翻库中每一条论据，绝不允许「摆设论据」或孤岛结论混入史料库。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* GitHub PR Contribution Guide */}
      <section className="archival-card rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-serif-editorial text-2xl font-bold text-[var(--fw-ink)] flex items-center gap-2">
              <GitPullRequest className="w-5 h-5 text-[#991B1B] dark:text-[#F87171]" />
              <span>三、在 GitHub 上参与史料修订与同行评议</span>
            </h2>
            <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)]">
              所有历史档案以人类可读的 YAML 存于仓库{' '}
              <code className="font-mono-tabular">data/events/&lt;event-id&gt;/</code>{' '}
              目录，任何学者与读者皆可通过 Pull Request 补充一手史料或推翻既有论据。
            </p>
          </div>
          <PublicRepoAction
            href={TMS_CONSTANTS.REPO_URL}
            actionKind="repo"
            testId="methodology-repo-link"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] text-xs font-semibold shrink-0"
          >
            <span>访问 GitHub 仓库</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </PublicRepoAction>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm">
          <li className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
            <div className="font-mono-tabular font-bold text-[#991B1B] dark:text-[#FCA5A5]">
              STEP 01 · 编辑 YAML 史料
            </div>
            <p className="text-[var(--fw-ink-secondary)] leading-relaxed">
              修改 <code className="font-mono-tabular">sources.yaml</code> /{' '}
              <code className="font-mono-tabular">evidence.yaml</code> /{' '}
              <code className="font-mono-tabular">arguments.yaml</code>，附上可查验的文献出处与可证伪条件。
            </p>
          </li>
          <li className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
            <div className="font-mono-tabular font-bold text-[#1D4ED8] dark:text-[#60A5FA]">
              STEP 02 · 自动波及影响评估
            </div>
            <p className="text-[var(--fw-ink-secondary)] leading-relaxed">
              提交 PR 后，GitHub Actions 自动运行 <code className="font-mono-tabular">factwiki validate</code> 与{' '}
              <code className="font-mono-tabular">factwiki diff</code>，并在 PR 评论区贴出「结论置信度变动清单」。
            </p>
          </li>
          <li className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1.5">
            <div className="font-mono-tabular font-bold text-[#1E5631] dark:text-[#4ADE80]">
              STEP 03 · 合并即实时重算发布
            </div>
            <p className="text-[var(--fw-ink-secondary)] leading-relaxed">
              修订经社区审校合并至 <code className="font-mono-tabular">main</code> 分支后，自动重新编译并部署到 GitHub Pages，所有结论即时更新。
            </p>
          </li>
        </ol>

        <div className="flex items-center gap-2 text-xs text-[var(--fw-ink-muted)] pt-2 border-t border-[var(--fw-border)]">
          <ShieldCheck className="w-4 h-4 text-[#1E5631] dark:text-[#4ADE80] shrink-0" />
          <span>
            Schema 强制拒绝在 <code className="font-mono-tabular">claims.yaml</code> 中写入任何静态结论状态或置信度——史学结论永远只由论据图谱说了算。
          </span>
        </div>
      </section>
    </div>
  );
}
