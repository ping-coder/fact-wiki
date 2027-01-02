import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  BookOpen,
  CalendarClock,
  Clock,
  Database,
  FileSearch,
  Flame,
  Scale,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  formatYearDisplay,
  formatYearShort,
  partitionHomeShowcase,
  sortEventSummaries,
  type CompiledSiteIndex,
} from '@factwiki/schema';
import { fetchSiteIndex } from '../lib/data';
import { EventCard } from '../components/EventCard';

export function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [siteIndex, setSiteIndex] = useState<CompiledSiteIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = '史鉴 FactWiki · 可证伪史实维基';
  }, []);

  useEffect(() => {
    const hashEventParam = searchParams.get('event')?.trim();
    const rootSearchParams = new URLSearchParams(window.location.search);
    const rootEventParam = rootSearchParams.get('event')?.trim();
    const legacyEventParam = hashEventParam || rootEventParam;
    if (legacyEventParam) {
      if (rootEventParam) {
        rootSearchParams.delete('event');
        const nextSearch = rootSearchParams.toString();
        const nextUrl =
          window.location.pathname +
          (nextSearch ? `?${nextSearch}` : '') +
          window.location.hash;
        window.history.replaceState(null, '', nextUrl);
      }
      navigate(`/event/${encodeURIComponent(legacyEventParam)}`, {
        replace: true,
      });
    }
  }, [searchParams, navigate]);

  useEffect(() => {
    let active = true;
    fetchSiteIndex()
      .then((data) => {
        if (active) setSiteIndex(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : '加载史实档案失败');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const showcase = useMemo(
    () => partitionHomeShowcase(siteIndex?.events ?? []),
    [siteIndex],
  );

  const topHotEvent = useMemo(() => {
    if (!siteIndex || siteIndex.events.length === 0) return null;
    return sortEventSummaries(siteIndex.events, 'hot')[0] ?? null;
  }, [siteIndex]);

  const topFigures = useMemo(
    () => (siteIndex?.figures ?? []).slice(0, 5),
    [siteIndex],
  );

  const topCoreYears = useMemo(() => {
    if (!siteIndex) return [];
    const core = siteIndex.yearStats.filter((y) => y.coreEventCount > 0);
    const picked = [...core]
      .sort(
        (a, b) =>
          b.coreEventCount - a.coreEventCount ||
          b.coreNodeCount - a.coreNodeCount ||
          b.year - a.year,
      )
      .slice(0, 6);
    return picked.sort((a, b) => a.year - b.year);
  }, [siteIndex]);

  const homeReturnContext = useMemo(() => ({ label: '首页', to: '/' }), []);

  return (
    <div className="space-y-12 pb-8">
      {/* Editorial Archival Hero */}
      <section className="relative border-b border-[var(--fw-border)] bg-[var(--fw-surface)]/80 archival-paper-grid">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-8 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--fw-paper)] border border-[var(--fw-border-strong)] text-xs font-medium text-[var(--fw-ink-secondary)]">
                <span className="w-2 h-2 rounded-full bg-[#991B1B] dark:bg-[#F87171]" />
                <span>GitHub 开源共编 · 浏览器端实时真理维护系统（TMS）</span>
              </div>

              <div className="space-y-3">
                <h1 className="font-serif-editorial text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--fw-ink)] leading-[1.22]">
                  史鉴 · 可证伪史实维基
                </h1>
                <blockquote className="font-serif-editorial text-lg sm:text-xl text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed border-l-3 border-[#991B1B] dark:border-[#F87171] pl-4 py-0.5">
                  「每一条史学结论，都向其背后的每一条论据负责；推翻任一论据，即可亲眼见证结论的动摇与崩塌。」
                </blockquote>
              </div>

              <p className="text-sm sm:text-base text-[var(--fw-ink-secondary)] leading-relaxed max-w-2xl">
                传统百科只给出一份静止的定论文本；
                <strong>史鉴（FactWiki）</strong>
                将每桩历史事件的原始档案、考古实证与史学争议编织为显式的有向依赖图谱（DAG）。所有结论的成立与否均禁止硬编码，而由开源引擎实时计算——支持按《史记》纪传体与《资治通鉴》编年体双体系检索导读。
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/archive"
                  data-testid="home-cta-archive"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF7F2] text-sm font-semibold shadow-xs transition-colors"
                >
                  <Archive className="w-4 h-4" />
                  <span>进入史实档案馆</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                {topHotEvent && (
                  <Link
                    to={`/event/${topHotEvent.id}`}
                    state={{ returnContext: homeReturnContext }}
                    data-testid="home-cta-hot-experiment"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#F5C2C2] dark:border-[#F87171]/40 bg-[#FEF2F2]/75 dark:bg-[#991B1B]/20 hover:bg-[#FEF2F2] dark:hover:bg-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5] text-sm font-semibold transition-colors"
                  >
                    <Flame className="w-4 h-4" />
                    <span>体验焦点推翻实验</span>
                  </Link>
                )}

                <Link
                  to="/methodology"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] text-sm font-medium transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <span>方法论与演算场</span>
                </Link>
              </div>
            </div>

            {/* Right: Archival Epistemic Chain Diagram Card */}
            <div className="lg:col-span-4">
              <div className="archival-card rounded-xl p-5 space-y-3.5">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-[var(--fw-border)]">
                  <span className="font-serif-editorial font-bold text-sm text-[var(--fw-ink)]">
                    史实可证伪推演链
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                    DAG · TMS v1
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-3 flex items-start gap-2.5">
                    <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#EFF6FF] dark:bg-[#1D4ED8]/25 text-[#1D4ED8] dark:text-[#60A5FA]">
                      01
                    </span>
                    <div>
                      <div className="font-semibold text-[var(--fw-ink)]">
                        一手史料与原子论据（Evidence）
                      </div>
                      <p className="text-[var(--fw-ink-muted)] mt-0.5">
                        附原文引证、史料偏见说明及明确的「可证伪条件」。
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] p-3 flex items-start gap-2.5">
                    <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#FFFBEB] dark:bg-[#B45309]/25 text-[#B45309] dark:text-[#FBBF24]">
                      02
                    </span>
                    <div>
                      <div className="font-semibold text-[var(--fw-ink)]">
                        有向论证边与中间推论（Sub-Claim）
                      </div>
                      <p className="text-[var(--fw-ink-muted)] mt-0.5">
                        显式区分必要前提{' '}
                        <code className="font-mono-tabular">requires</code>、佐证{' '}
                        <code className="font-mono-tabular">supports</code>、反证{' '}
                        <code className="font-mono-tabular">contradicts</code>{' '}
                        与边界限定。
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#FEF2F2]/70 dark:bg-[#991B1B]/18 border border-[#F5C2C2] dark:border-[#F87171]/35 p-3 flex items-start gap-2.5">
                    <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#991B1B] text-[#FAF7F2]">
                      03
                    </span>
                    <div>
                      <div className="font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                        核心史学结论（实时推导）
                      </div>
                      <p className="text-[var(--fw-ink-secondary)] mt-0.5">
                        任一上游论据被推翻，结论置信度与状态必然级联重算，拒绝黑箱定论。
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 6-Tile Archive-Wide Live Metrics Strip */}
          {siteIndex && (
            <div
              data-testid="archive-stats"
              className="mt-10 pt-8 border-t border-[var(--fw-border)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4"
            >
              <MetricTile
                icon={
                  <Database className="w-4 h-4 text-[#991B1B] dark:text-[#F87171]" />
                }
                label="深度考辨事件"
                value={siteIndex.stats.totalEvents}
                unit="件档案"
              />
              <MetricTile
                icon={
                  <BookOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                }
                label="验证一手与文献史料"
                value={siteIndex.stats.totalSources}
                unit="部出处"
              />
              <MetricTile
                icon={
                  <FileSearch className="w-4 h-4 text-[#1E5631] dark:text-[#4ADE80]" />
                }
                label="原子可证伪论据"
                value={siteIndex.stats.totalEvidence}
                unit="条节点"
              />
              <MetricTile
                icon={
                  <Scale className="w-4 h-4 text-[var(--fw-ink-secondary)]" />
                }
                label="动态推导核心结论"
                value={siteIndex.stats.totalConclusions}
                unit="项命题"
              />
              <MetricTile
                icon={
                  <Flame className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" />
                }
                label="承重关键论据"
                value={siteIndex.stats.totalKeystones}
                unit="枚基石"
                highlight
              />
              <MetricTile
                icon={
                  <Users className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                }
                label="收载历史人物"
                value={siteIndex.stats.totalFigures}
                unit="位人物"
              />
            </div>
          )}
        </div>
      </section>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {error ? (
          <div className="archival-card rounded-xl p-8 text-center space-y-2 border-[#F5C2C2] dark:border-[#F87171]/40">
            <p className="text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
              档案数据加载失败
            </p>
            <p className="text-xs text-[var(--fw-ink-muted)]">{error}</p>
          </div>
        ) : !siteIndex ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="archival-card rounded-xl p-6 h-64 animate-pulse bg-[var(--fw-surface-alt)]/40"
              />
            ))}
          </div>
        ) : siteIndex.events.length === 0 ? (
          <div
            data-testid="empty-archive-state"
            className="archival-card rounded-xl p-10 sm:p-12 text-center space-y-4"
          >
            <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold text-[var(--fw-ink)]">
              当前公开库暂无史实条目
            </h2>
            <p className="text-sm text-[var(--fw-ink-secondary)] max-w-md mx-auto leading-relaxed">
              当前公开库为空（0 项事件、0 条史料、0 条论据、0 项结论、0
              位人物）。首批经对抗核验与人工签发的史实档案发布后，将自动开放双体系导读与焦点考辨橱窗。
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                to="/archive"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-xs font-medium text-[var(--fw-ink)]"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>查看档案馆空库状态</span>
              </Link>
              <Link
                to="/methodology"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] text-xs font-semibold"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>体验交互式 TMS 演算场</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Dual-System Quick Guide Cards (Biographical × Chronicle) */}
            <section
              data-testid="home-dual-guide"
              className="grid grid-cols-1 lg:grid-cols-2 gap-6"
            >
              {/* Left Card: Biographical Guide (《史记》体例) */}
              <div className="archival-card rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-lg bg-[#991B1B] text-[#FAF7F2] flex items-center justify-center font-serif-editorial text-lg font-bold shrink-0 shadow-xs"
                        aria-hidden="true"
                      >
                        传
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#991B1B] dark:text-[#FCA5A5]">
                          《史记》体例 · 以人系事
                        </div>
                        <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
                          纪传体 · 人物导读
                        </h2>
                      </div>
                    </div>
                    <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)] shrink-0">
                      {siteIndex.stats.totalFigures} 位人物
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                    循人物生平轴线纵览跨事件史事，自动对照公历年份与周岁年龄，区隔主传核心与关联当事方。
                  </p>

                  {topFigures.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {topFigures.map((fig) => (
                        <Link
                          key={fig.id}
                          to={`/archive/figures/${fig.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] hover:border-[#991B1B] dark:hover:border-[#F87171] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] text-xs font-medium text-[var(--fw-ink)] transition-colors"
                        >
                          <span className="font-serif-editorial font-bold">
                            {fig.name}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                            {fig.totalEventCount} 件 ·{' '}
                            {formatYearShort(fig.startYear)}–
                            {formatYearShort(fig.endYear)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--fw-ink-muted)] rounded-lg bg-[var(--fw-paper)] border border-dashed border-[var(--fw-border)] px-3 py-2">
                      当前库内档案尚未补录结构化人物索引；补录人物主档后将在此自动呈现核心传主直达胶囊。
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--fw-border)] flex items-center justify-between text-xs">
                  <span className="text-[var(--fw-ink-muted)]">
                    左轴生平时间线 × 右侧当年考辨
                  </span>
                  <Link
                    to="/archive/figures"
                    data-testid="home-guide-figures-link"
                    className="inline-flex items-center gap-1 font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline"
                  >
                    <span>浏览全部人物名录</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              {/* Right Card: Chronicle Guide (《资治通鉴》体例) */}
              <div className="archival-card rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-lg bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] flex items-center justify-center font-serif-editorial text-lg font-bold shrink-0 shadow-xs"
                        aria-hidden="true"
                      >
                        年
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#1D4ED8] dark:text-[#93C5FD]">
                          《资治通鉴》体例 · 以年系事
                        </div>
                        <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
                          编年体 · 通鉴导读
                        </h2>
                      </div>
                    </div>
                    {siteIndex.yearRange && (
                      <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)] shrink-0">
                        {formatYearShort(siteIndex.yearRange.minYear)} —{' '}
                        {formatYearShort(siteIndex.yearRange.maxYear)}
                      </span>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                    以公历年份为纲，打通同年多件并发档案与月日细分节点，默认隔离后世史料形成与文保节点。
                  </p>

                  {topCoreYears.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {topCoreYears.map((ys) => (
                        <Link
                          key={ys.year}
                          to={`/archive/chronicle/${ys.year}`}
                          data-testid={`home-year-pill-${ys.year}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD] text-xs font-mono-tabular font-medium text-[var(--fw-ink)] transition-colors"
                          title={formatYearDisplay(ys.year)}
                        >
                          <CalendarClock className="w-3.5 h-3.5 opacity-70" />
                          <span className="font-semibold">
                            {formatYearShort(ys.year)}
                          </span>
                          <span className="text-[11px] text-[var(--fw-ink-muted)]">
                            · {ys.coreEventCount}件
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--fw-border)] flex items-center justify-between text-xs">
                  <span className="text-[var(--fw-ink-muted)]">
                    按事件分组 × 跨事件月日编年流
                  </span>
                  <Link
                    to="/archive/chronicle"
                    data-testid="home-guide-chronicle-link"
                    className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                  >
                    <span>进入编年通鉴</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </section>

            {/* Showcase Sections (Deduplicated Compact Split vs Full) */}
            {showcase.mode === 'compact_split' ? (
              <>
                <section
                  data-testid="home-hot-section"
                  className="space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] mb-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>TMS 史学关注度指数自动甄选</span>
                      </div>
                      <h2 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
                        焦点考辨档案
                      </h2>
                    </div>
                    <Link
                      to="/archive?sort=hot"
                      className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0"
                    >
                      <span>按热度查看全部</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {showcase.hot.map((ev) => (
                      <EventCard
                        key={ev.id}
                        event={ev}
                        showHotBadge
                        referenceGeneratedAt={siteIndex.generatedAt}
                        returnContext={homeReturnContext}
                      />
                    ))}
                  </div>
                </section>

                {showcase.latest.length > 0 && (
                  <section
                    data-testid="home-latest-section"
                    className="space-y-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E5631] dark:text-[#4ADE80] mb-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>近期签发与修订档案（与焦点区自动去重）</span>
                        </div>
                        <h2 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
                          近期上架档案
                        </h2>
                      </div>
                      <Link
                        to="/archive?sort=latest"
                        className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:underline shrink-0"
                      >
                        <span>进入全部档案库</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {showcase.latest.map((ev) => (
                        <EventCard
                          key={ev.id}
                          event={ev}
                          referenceGeneratedAt={siteIndex.generatedAt}
                          returnContext={homeReturnContext}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            ) : (
              <>
                <section
                  data-testid="home-latest-section"
                  className="space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E5631] dark:text-[#4ADE80] mb-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>按正式签发与修订时序排列</span>
                      </div>
                      <h2 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
                        最新上架档案
                      </h2>
                    </div>
                    <Link
                      to="/archive?sort=latest"
                      className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:underline shrink-0"
                    >
                      <span>全部档案</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {showcase.latest.map((ev) => (
                      <EventCard
                        key={ev.id}
                        event={ev}
                        referenceGeneratedAt={siteIndex.generatedAt}
                        returnContext={homeReturnContext}
                      />
                    ))}
                  </div>
                </section>

                <section
                  data-testid="home-hot-section"
                  className="space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] mb-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>争议张力 × 推翻烈度 × 证据厚度</span>
                      </div>
                      <h2 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
                        最热 · 焦点考辨档案
                      </h2>
                    </div>
                    <Link
                      to="/archive?sort=hot"
                      className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0"
                    >
                      <span>按热度查看全部</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {showcase.hot.map((ev) => (
                      <EventCard
                        key={ev.id}
                        event={ev}
                        showHotBadge
                        referenceGeneratedAt={siteIndex.generatedAt}
                        returnContext={homeReturnContext}
                      />
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* Verification Integrity Strip */}
            <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-t border-[var(--fw-border)] text-xs text-[var(--fw-ink-muted)]">
              <div className="inline-flex items-center gap-1.5 font-mono-tabular">
                <ShieldCheck className="w-4 h-4 text-[#1E5631] dark:text-[#4ADE80] shrink-0" />
                <span>
                  全部 {siteIndex.stats.totalEvidence}{' '}
                  条原子论据均已通过严格推翻影响不变式校验
                </span>
              </div>
              <Link
                to="/archive"
                className="inline-flex items-center gap-1 font-medium text-[var(--fw-ink)] hover:text-[#991B1B] dark:hover:text-[#FCA5A5]"
              >
                <span>在档案馆中检索全部 {siteIndex.stats.totalEvents} 件档案</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function MetricTile({
  icon,
  label,
  value,
  unit,
  highlight = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  unit: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl px-4 py-3.5 border ${
        highlight
          ? 'bg-[#FFFBEB]/80 dark:bg-[#B45309]/15 border-[#F4D58D] dark:border-[#FBBF24]/35'
          : 'bg-[var(--fw-surface)] border-[var(--fw-border)]'
      }`}
    >
      <div className="flex items-center gap-1.5 text-xs text-[var(--fw-ink-muted)]">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="font-mono-tabular text-2xl font-bold text-[var(--fw-ink)]">
          {value}
        </span>
        <span className="text-xs text-[var(--fw-ink-muted)]">{unit}</span>
      </div>
    </div>
  );
}
