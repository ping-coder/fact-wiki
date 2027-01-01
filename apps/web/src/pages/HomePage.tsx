import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Database,
  FileSearch,
  Flame,
  GitBranch,
  Layers,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  CompiledSiteIndex,
  EventCategory,
  EventEra,
} from '@factwiki/schema';
import { fetchSiteIndex } from '../lib/data';
import { CATEGORY_LABELS, CATEGORY_ORDER, ERA_LABELS } from '../lib/labels';
import { EventCard } from '../components/EventCard';

export function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [siteIndex, setSiteIndex] = useState<CompiledSiteIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEra, setSelectedEra] = useState<'all' | EventEra>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | EventCategory>(
    'all',
  );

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

  const availableEras = useMemo(() => {
    if (!siteIndex) return [];
    const seen = new Set<EventEra>();
    for (const ev of siteIndex.events) seen.add(ev.era);
    return Array.from(seen);
  }, [siteIndex]);

  const availableCategories = useMemo(() => {
    if (!siteIndex) return [];
    const seen = new Set<EventCategory>();
    for (const ev of siteIndex.events) seen.add(ev.category);
    return CATEGORY_ORDER.filter((cat) => seen.has(cat));
  }, [siteIndex]);

  const filteredEvents = useMemo(() => {
    if (!siteIndex) return [];
    const q = searchQuery.trim().toLowerCase();
    return siteIndex.events.filter((ev) => {
      if (selectedEra !== 'all' && ev.era !== selectedEra) return false;
      if (selectedCategory !== 'all' && ev.category !== selectedCategory) {
        return false;
      }
      if (q) {
        const hay = [
          ev.title,
          ev.subtitle,
          ev.englishTitle ?? '',
          ev.dateDisplay,
          ev.region,
          ev.summary,
          ev.coreQuestion,
          ...ev.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [siteIndex, searchQuery, selectedEra, selectedCategory]);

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
                传统百科只给出一份静止的定论文本；<strong>史鉴（FactWiki）</strong>将每桩历史事件的原始档案、考古实证与史学争议编织为显式的有向依赖图谱（DAG）。所有结论的成立与否均禁止硬编码，而由开源引擎实时计算——点击「假设推翻」任一论据，即刻目睹级联传导、前提崩塌与反证复权。
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {siteIndex?.events[0] && (
                  <Link
                    to={`/event/${siteIndex.events[0].id}`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF7F2] text-sm font-semibold shadow-xs transition-colors"
                  >
                    <Flame className="w-4 h-4" />
                    <span>立即体验反事实推翻实验</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
                <Link
                  to="/methodology"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] text-sm font-medium transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
                  <span>阅读传播数学与交互演算场</span>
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
                        显式区分必要前提 <code className="font-mono-tabular">requires</code>、佐证 <code className="font-mono-tabular">supports</code>、反证 <code className="font-mono-tabular">contradicts</code> 与边界限定。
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

          {/* Archive-wide Live Metrics Strip */}
          {siteIndex && (
            <div
              data-testid="archive-stats"
              className="mt-10 pt-8 border-t border-[var(--fw-border)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4"
            >
              <MetricTile
                icon={<Database className="w-4 h-4 text-[#991B1B] dark:text-[#F87171]" />}
                label="深度考辨事件"
                value={siteIndex.stats.totalEvents}
                unit="件档案"
              />
              <MetricTile
                icon={<BookOpen className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />}
                label="验证一手与文献史料"
                value={siteIndex.stats.totalSources}
                unit="部出处"
              />
              <MetricTile
                icon={<FileSearch className="w-4 h-4 text-[#1E5631] dark:text-[#4ADE80]" />}
                label="原子可证伪论据"
                value={siteIndex.stats.totalEvidence}
                unit="条节点"
              />
              <MetricTile
                icon={<Scale className="w-4 h-4 text-[var(--fw-ink-secondary)]" />}
                label="动态推导核心结论"
                value={siteIndex.stats.totalConclusions}
                unit="项命题"
              />
              <MetricTile
                icon={<Flame className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" />}
                label="承重关键论据"
                value={siteIndex.stats.totalKeystones}
                unit="枚基石"
                highlight
              />
            </div>
          )}
        </div>
      </section>

      {/* Main Archive Catalog Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
              史实专论档案库
            </h2>
            <p className="text-sm text-[var(--fw-ink-secondary)] mt-1">
              择一历史公案进入深度考辨，审视其底层论据图谱并随时发起反事实推翻检验。
            </p>
          </div>
          {siteIndex && (
            <div className="font-mono-tabular text-xs text-[var(--fw-ink-muted)] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1E5631] dark:text-[#4ADE80]" />
              <span>
                {siteIndex.stats.totalEvents === 0
                  ? '当前公开库暂无史实条目（0 条记录）'
                  : `全部 ${siteIndex.stats.totalEvidence} 条论据已通过严格推翻影响不变式校验`}
              </span>
            </div>
          )}
        </div>

        {/* Search & Era/Category Filter Bar */}
        <div className="archival-card rounded-xl p-4 space-y-3.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--fw-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="检索历史事件、核心争点、时代地域或标签…"
              data-testid="home-search-input"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg text-sm bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none focus:border-[var(--fw-border-strong)]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            {/* Era filter pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--fw-ink-muted)] font-medium mr-1 inline-flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" />
                <span>时代：</span>
              </span>
              <FilterPill
                active={selectedEra === 'all'}
                onClick={() => setSelectedEra('all')}
                label="全部时代"
              />
              {availableEras.map((era) => (
                <FilterPill
                  key={era}
                  active={selectedEra === era}
                  onClick={() => setSelectedEra(era)}
                  label={ERA_LABELS[era]}
                />
              ))}
            </div>

            {/* Category filter pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--fw-ink-muted)] font-medium mr-1 inline-flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5" />
                <span>专题：</span>
              </span>
              <FilterPill
                active={selectedCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
                label="全部分类"
              />
              {availableCategories.map((cat) => (
                <FilterPill
                  key={cat}
                  active={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                  label={CATEGORY_LABELS[cat]}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Loading / Error / Event Cards Grid */}
        {error ? (
          <div className="archival-card rounded-xl p-8 text-center space-y-2 border-[#F5C2C2] dark:border-[#F87171]/40">
            <p className="text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
              档案数据加载失败
            </p>
            <p className="text-xs text-[var(--fw-ink-muted)]">{error}</p>
          </div>
        ) : !siteIndex ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="archival-card rounded-xl p-6 h-80 animate-pulse bg-[var(--fw-surface-alt)]/40"
              />
            ))}
          </div>
        ) : siteIndex.events.length === 0 ? (
          <div
            data-testid="empty-archive-state"
            className="archival-card rounded-xl p-10 sm:p-12 text-center space-y-3"
          >
            <h3 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
              当前公开库暂无史实条目
            </h3>
            <p className="text-sm text-[var(--fw-ink-secondary)] max-w-md mx-auto leading-relaxed">
              {searchQuery.trim()
                ? '当前公开库为空（0 条记录），暂无可匹配的检索结果。'
                : '当前公开库为空（0 项事件、0 条史料、0 条论据、0 项结论）。'}
            </p>
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedEra('all');
                  setSelectedCategory('all');
                }}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] cursor-pointer"
              >
                清空检索
              </button>
            )}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="archival-card rounded-xl p-12 text-center space-y-3">
            <p className="text-sm text-[var(--fw-ink-secondary)]">
              当前检索或筛选条件下未找到匹配的历史事件档案。
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedEra('all');
                setSelectedCategory('all');
              }}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] cursor-pointer"
            >
              清空全部筛选条件
            </button>
          </div>
        ) : (
          <div
            data-testid="events-grid"
            className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {filteredEvents.map((ev) => (
              <EventCard key={ev.id} event={ev} />
            ))}
          </div>
        )}
      </section>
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

function FilterPill({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2.5 py-1 rounded-full border transition-colors cursor-pointer whitespace-nowrap ${
        active
          ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] border-transparent font-semibold'
          : 'bg-[var(--fw-paper)] text-[var(--fw-ink-secondary)] border-[var(--fw-border)] hover:border-[var(--fw-border-strong)] hover:text-[var(--fw-ink)]'
      }`}
    >
      {label}
    </button>
  );
}
