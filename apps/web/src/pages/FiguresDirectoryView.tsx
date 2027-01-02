import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpDown,
  CalendarClock,
  Layers,
  Search,
  Sparkles,
  Tag,
  Users,
} from 'lucide-react';
import {
  compareLex,
  formatYearShort,
  type CompiledEventSummary,
  type CompiledFigureSummary,
  type EventEra,
} from '@factwiki/schema';
import { useArchiveContext } from '../components/ArchiveLayout';
import { ERA_LABELS, ERA_ORDER } from '../lib/labels';

type FigureScopeFilter = 'all' | 'protagonist';
type FigureSortMode = 'events' | 'birth' | 'name';

export function FiguresDirectoryView() {
  const { siteIndex, error } = useArchiveContext();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    document.title = '纪传体 · 人物名录 · 史鉴 FactWiki';
  }, []);

  const searchQuery = searchParams.get('q') ?? '';
  const scope: FigureScopeFilter =
    searchParams.get('scope') === 'protagonist' ? 'protagonist' : 'all';
  const selectedEra = (searchParams.get('era') as EventEra | null) ?? 'all';
  const selectedDomain = searchParams.get('domain') ?? 'all';
  const rawSort = searchParams.get('sort');
  const sortMode: FigureSortMode =
    rawSort === 'birth' || rawSort === 'name' ? rawSort : 'events';

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (
      !value ||
      value === 'all' ||
      (key === 'scope' && value === 'all') ||
      (key === 'sort' && value === 'events')
    ) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const eventById = useMemo(
    () =>
      new Map<string, CompiledEventSummary>(
        (siteIndex?.events ?? []).map((e) => [e.id, e]),
      ),
    [siteIndex],
  );

  const availableEras = useMemo(() => {
    const seen = new Set<EventEra>();
    for (const fig of siteIndex?.figures ?? []) seen.add(fig.era);
    return ERA_ORDER.filter((era) => seen.has(era));
  }, [siteIndex]);

  const availableDomains = useMemo(() => {
    const seen = new Set<string>();
    for (const fig of siteIndex?.figures ?? []) {
      for (const d of fig.domains) seen.add(d);
    }
    return Array.from(seen).sort(compareLex);
  }, [siteIndex]);

  const filteredFigures = useMemo(() => {
    if (!siteIndex) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = siteIndex.figures.filter((fig) => {
      if (scope === 'protagonist' && fig.protagonistEventCount < 1) return false;
      if (selectedEra !== 'all' && fig.era !== selectedEra) return false;
      if (selectedDomain !== 'all' && !fig.domains.includes(selectedDomain)) {
        return false;
      }
      if (q) {
        const hay = [
          fig.name,
          fig.id,
          ...fig.aliases,
          fig.briefBio ?? '',
          ...fig.domains,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'birth') {
        const ba = a.birthYear ?? Number.POSITIVE_INFINITY;
        const bb = b.birthYear ?? Number.POSITIVE_INFINITY;
        return ba - bb || a.startYear - b.startYear || compareLex(a.id, b.id);
      }
      if (sortMode === 'name') {
        return (
          a.name.localeCompare(b.name, 'zh-CN') || compareLex(a.id, b.id)
        );
      }
      return (
        (a.featuredRank ?? Infinity) - (b.featuredRank ?? Infinity) ||
        b.protagonistEventCount - a.protagonistEventCount ||
        b.totalEventCount - a.totalEventCount ||
        compareLex(a.id, b.id)
      );
    });
  }, [siteIndex, searchQuery, scope, selectedEra, selectedDomain, sortMode]);

  const protagonists = useMemo(
    () => filteredFigures.filter((f) => f.protagonistEventCount >= 1),
    [filteredFigures],
  );
  const relatedFigures = useMemo(
    () => filteredFigures.filter((f) => f.protagonistEventCount === 0),
    [filteredFigures],
  );

  if (error) {
    return (
      <div className="archival-card rounded-xl p-8 text-center space-y-2 border-[#F5C2C2] dark:border-[#F87171]/40">
        <p className="text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
          人物名录加载失败
        </p>
        <p className="text-xs text-[var(--fw-ink-muted)]">{error}</p>
      </div>
    );
  }

  if (!siteIndex) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[1, 2].map((n) => (
          <div
            key={n}
            className="archival-card rounded-xl p-6 h-56 animate-pulse bg-[var(--fw-surface-alt)]/40"
          />
        ))}
      </div>
    );
  }

  if (siteIndex.figures.length === 0) {
    return (
      <div
        data-testid="figures-empty-state"
        className="archival-card rounded-xl p-10 sm:p-12 text-center space-y-4"
      >
        <div className="w-12 h-12 mx-auto rounded-lg bg-[var(--fw-surface-alt)] border border-[var(--fw-border-strong)] flex items-center justify-center font-serif-editorial text-xl font-bold text-[#991B1B] dark:text-[#FCA5A5]">
          传
        </div>
        <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold text-[var(--fw-ink)]">
          {siteIndex.events.length === 0
            ? '当前公开库暂无历史人物名录'
            : '当前公开库档案暂未标注结构化人物索引'}
        </h2>
        <p className="text-sm text-[var(--fw-ink-secondary)] max-w-lg mx-auto leading-relaxed">
          {siteIndex.events.length === 0
            ? '当前公开库为空（0 位人物）。待首批史实事件与人物元数据签发上线后，纪传体将按主传人物与关联当事方自动建目。'
            : `当前公开库已收载 ${siteIndex.events.length} 件史实档案，待人物主档与事件人物映射补录上线后，可在此循人物生平时间线纵览跨事件史事。`}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link
            to="/archive"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FAF7F2] text-xs font-semibold transition-colors"
          >
            <span>浏览全部史实档案</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/archive/chronicle"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] text-xs font-medium transition-colors"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>前往编年体通鉴</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="figures-directory-view">
      {/* Search & Filter Bar */}
      <div className="archival-card rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--fw-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => updateParam('q', e.target.value)}
              placeholder="检索人物姓名、字号别名、英文拼写或小传关键词…"
              data-testid="figures-search-input"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg text-sm bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none focus:border-[var(--fw-border-strong)]"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 text-xs">
            <div className="inline-flex items-center rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-0.5">
              <button
                type="button"
                onClick={() => updateParam('scope', 'all')}
                data-testid="figures-scope-all"
                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-colors ${
                  scope === 'all'
                    ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                }`}
              >
                全部人物
              </button>
              <button
                type="button"
                onClick={() => updateParam('scope', 'protagonist')}
                data-testid="figures-scope-protagonist"
                className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-colors ${
                  scope === 'protagonist'
                    ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                }`}
              >
                仅主传人物
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[var(--fw-ink-muted)]" />
              <span className="sr-only">人物排序</span>
              <select
                value={sortMode}
                onChange={(e) => updateParam('sort', e.target.value)}
                data-testid="figures-sort-select"
                className="bg-transparent text-[var(--fw-ink)] font-medium focus:outline-none cursor-pointer"
              >
                <option value="events">按涉及档案数</option>
                <option value="birth">按生年先后</option>
                <option value="name">按姓名拼音</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {availableEras.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[var(--fw-ink-muted)] inline-flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5" />
                  <span>时代：</span>
                </span>
                <PillButton
                  active={selectedEra === 'all'}
                  onClick={() => updateParam('era', 'all')}
                  label="全部"
                />
                {availableEras.map((era) => (
                  <PillButton
                    key={era}
                    active={selectedEra === era}
                    onClick={() => updateParam('era', era)}
                    label={ERA_LABELS[era]}
                  />
                ))}
              </div>
            )}

            {availableDomains.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[var(--fw-ink-muted)] inline-flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5" />
                  <span>领域：</span>
                </span>
                <PillButton
                  active={selectedDomain === 'all'}
                  onClick={() => updateParam('domain', 'all')}
                  label="全部"
                />
                {availableDomains.map((domain) => (
                  <PillButton
                    key={domain}
                    active={selectedDomain === domain}
                    onClick={() => updateParam('domain', domain)}
                    label={domain}
                  />
                ))}
              </div>
            )}
          </div>

          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
            命中 {filteredFigures.length} / {siteIndex.figures.length} 位人物
          </span>
        </div>
      </div>

      {filteredFigures.length === 0 ? (
        <div className="archival-card rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-[var(--fw-ink-secondary)]">
            当前筛选条件下未找到匹配的历史人物。
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] cursor-pointer"
          >
            清空筛选条件
          </button>
        </div>
      ) : (
        <>
          {/* Tier 1: Protagonist Figures (本纪 / 列传级) */}
          {protagonists.length > 0 && (
            <section
              data-testid="figures-protagonist-section"
              className="space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-5 rounded-xs bg-[#991B1B] dark:bg-[#F87171]" />
                <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
                  主传人物（本纪／列传级）
                </h2>
                <span className="font-mono-tabular text-xs text-[var(--fw-ink-muted)]">
                  {protagonists.length} 位
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {protagonists.map((fig) => (
                  <FigureProtagonistCard
                    key={fig.id}
                    figure={fig}
                    eventById={eventById}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Tier 2: Related Historical Figures */}
          {scope === 'all' && relatedFigures.length > 0 && (
            <section
              data-testid="figures-related-section"
              className="space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-2 h-5 rounded-xs bg-[var(--fw-ink-secondary)]" />
                <h2 className="font-serif-editorial text-lg font-bold text-[var(--fw-ink)]">
                  关联历史人物（关键当事方与史源人物）
                </h2>
                <span className="font-mono-tabular text-xs text-[var(--fw-ink-muted)]">
                  {relatedFigures.length} 位
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {relatedFigures.map((fig) => (
                  <FigureCompactCard key={fig.id} figure={fig} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function formatLifespan(fig: CompiledFigureSummary): string | null {
  if (fig.birthYear !== undefined && fig.deathYear !== undefined) {
    return `${formatYearShort(fig.birthYear)}—${formatYearShort(fig.deathYear)}`;
  }
  if (fig.birthYear !== undefined) {
    return `${formatYearShort(fig.birthYear)} 生`;
  }
  if (fig.deathYear !== undefined) {
    return `卒于 ${formatYearShort(fig.deathYear)}`;
  }
  return null;
}

function FigureProtagonistCard({
  figure,
  eventById,
}: {
  figure: CompiledFigureSummary;
  eventById: Map<string, CompiledEventSummary>;
}) {
  const sealChar = figure.name.trim().charAt(0) || '传';
  const lifespan = formatLifespan(figure);
  const relatedCount =
    figure.keyParticipantEventCount + figure.mentionedEventCount;

  return (
    <article
      data-testid={`figure-card-${figure.id}`}
      className="archival-card rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-[var(--fw-border-strong)] transition-colors"
    >
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <span
              className="w-11 h-11 rounded-[6px] bg-[#991B1B] text-[#FAF7F2] flex items-center justify-center relative shrink-0 shadow-xs"
              aria-hidden="true"
            >
              <span className="absolute inset-[3px] border border-[#FAF7F2]/60 rounded-[3px]" />
              <span className="font-serif-editorial text-xl font-bold leading-none">
                {sealChar}
              </span>
            </span>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-baseline gap-2">
                <Link
                  to={`/archive/figures/${figure.id}`}
                  className="font-serif-editorial text-xl sm:text-2xl font-bold text-[var(--fw-ink)] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] transition-colors"
                >
                  {figure.name}
                </Link>
                {lifespan && (
                  <span className="font-mono-tabular text-xs text-[var(--fw-ink-muted)]">
                    （{lifespan}）
                  </span>
                )}
                {figure.featured && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-semibold bg-[#FEF2F2] dark:bg-[#991B1B]/28 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/40">
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>精选传主</span>
                  </span>
                )}
              </div>

              {figure.aliases.length > 0 && (
                <div className="text-xs text-[var(--fw-ink-muted)] truncate">
                  字号／别名：{figure.aliases.join('、')}
                </div>
              )}
            </div>
          </div>

          <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)] shrink-0">
            {figure.eraLabel ?? ERA_LABELS[figure.era]}
          </span>
        </div>

        {figure.briefBio && (
          <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
            {figure.briefBio}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
          <span className="px-2 py-0.5 rounded bg-[#FEF2F2] dark:bg-[#991B1B]/25 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/35 font-semibold">
            主角 {figure.protagonistEventCount} 件
          </span>
          {relatedCount > 0 && (
            <span className="px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] border border-[var(--fw-border)]">
              关联 {relatedCount} 件
            </span>
          )}
          <span className="text-[var(--fw-ink-muted)]">
            站内跨度：{formatYearShort(figure.startYear)}—
            {formatYearShort(figure.endYear)}
          </span>
        </div>

        {/* Sample Event Direct Links (sibling links, never nested) */}
        {figure.sampleEventIds.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-dashed border-[var(--fw-border)]">
            <div className="text-[11px] text-[var(--fw-ink-muted)]">
              代表档案：
            </div>
            {figure.sampleEventIds.map((evId) => {
              const ev = eventById.get(evId);
              if (!ev) return null;
              return (
                <Link
                  key={evId}
                  to={`/event/${ev.id}`}
                  state={{
                    returnContext: {
                      label: `纪传体 · ${figure.name}`,
                      to: `/archive/figures/${figure.id}`,
                    },
                  }}
                  className="flex items-center justify-between gap-2 text-xs py-1 text-[var(--fw-ink-secondary)] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] transition-colors"
                >
                  <span className="truncate">
                    · {ev.title}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] shrink-0">
                    {ev.dateDisplay}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[var(--fw-border)] flex items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {figure.domains.slice(0, 3).map((d) => (
            <span
              key={d}
              className="px-2 py-0.5 rounded-full bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[11px] text-[var(--fw-ink-muted)]"
            >
              {d}
            </span>
          ))}
        </div>
        <Link
          to={`/archive/figures/${figure.id}`}
          data-testid={`figure-open-${figure.id}`}
          className="inline-flex items-center gap-1 font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0"
        >
          <span>查看生平时间线</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </article>
  );
}

function FigureCompactCard({ figure }: { figure: CompiledFigureSummary }) {
  const sealChar = figure.name.trim().charAt(0) || '人';
  const lifespan = formatLifespan(figure);

  return (
    <Link
      to={`/archive/figures/${figure.id}`}
      data-testid={`figure-card-${figure.id}`}
      className="group archival-card rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[var(--fw-border-strong)] hover:shadow-xs transition-all"
    >
      <div className="space-y-2">
        <div className="flex items-start gap-3">
          <span
            className="w-9 h-9 rounded-[5px] bg-[#292524] dark:bg-[#3F3A35] text-[#FAF7F2] flex items-center justify-center relative shrink-0"
            aria-hidden="true"
          >
            <span className="absolute inset-[2.5px] border border-[#FAF7F2]/40 rounded-[2.5px]" />
            <span className="font-serif-editorial text-base font-bold leading-none">
              {sealChar}
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h3 className="font-serif-editorial text-base font-bold text-[var(--fw-ink)] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] transition-colors">
                {figure.name}
              </h3>
              {lifespan && (
                <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                  {lifespan}
                </span>
              )}
            </div>
            {figure.aliases.length > 0 && (
              <div className="text-[11px] text-[var(--fw-ink-muted)] truncate">
                {figure.aliases.join('、')}
              </div>
            )}
          </div>
        </div>

        {figure.briefBio && (
          <p className="text-xs text-[var(--fw-ink-secondary)] line-clamp-2 leading-relaxed">
            {figure.briefBio}
          </p>
        )}
      </div>

      <div className="pt-2 border-t border-[var(--fw-border)] flex items-center justify-between text-[11px] font-mono-tabular text-[var(--fw-ink-muted)]">
        <span className="inline-flex items-center gap-1">
          <Users className="w-3 h-3" />
          <span>
            涉及 {figure.totalEventCount} 件 ·{' '}
            {formatYearShort(figure.startYear)}—
            {formatYearShort(figure.endYear)}
          </span>
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-[var(--fw-ink-secondary)] group-hover:text-[#991B1B] dark:group-hover:text-[#FCA5A5] group-hover:translate-x-0.5 transition-transform" />
      </div>
    </Link>
  );
}

function PillButton({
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
