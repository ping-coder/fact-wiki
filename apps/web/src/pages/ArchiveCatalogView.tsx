import { useEffect, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  GitBranch,
  LayoutGrid,
  Layers,
  List,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  sortEventSummaries,
  type ArchiveSortMode,
  type EventCategory,
  type EventEra,
} from '@factwiki/schema';
import { useArchiveContext } from '../components/ArchiveLayout';
import { EventCard } from '../components/EventCard';
import {
  ARCHIVE_SORT_LABELS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  ERA_LABELS,
  ERA_ORDER,
} from '../lib/labels';

const VALID_SORTS = new Set<ArchiveSortMode>([
  'chronological',
  'latest',
  'hot',
  'controversy',
  'evidence',
]);

type StatusFilter = 'all' | 'contested' | 'keystone';
type ViewDensity = 'grid' | 'compact';

export function ArchiveCatalogView() {
  const { siteIndex, error } = useArchiveContext();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    document.title = '史实档案馆 · 史鉴 FactWiki';
  }, []);

  const searchQuery = searchParams.get('q') ?? '';
  const selectedEra = (searchParams.get('era') as EventEra | null) ?? 'all';
  const selectedCategory =
    (searchParams.get('cat') as EventCategory | null) ?? 'all';
  const statusParam = searchParams.get('status');
  const selectedStatus: StatusFilter =
    statusParam === 'contested' || statusParam === 'keystone'
      ? statusParam
      : 'all';
  const rawSort = searchParams.get('sort');
  const sortMode: ArchiveSortMode =
    rawSort && VALID_SORTS.has(rawSort as ArchiveSortMode)
      ? (rawSort as ArchiveSortMode)
      : 'chronological';
  const viewMode: ViewDensity =
    searchParams.get('view') === 'compact' ? 'compact' : 'grid';

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all' || (key === 'sort' && value === 'chronological') || (key === 'view' && value === 'grid')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const resetAllFilters = () => {
    const next = new URLSearchParams();
    if (sortMode !== 'chronological') next.set('sort', sortMode);
    if (viewMode !== 'grid') next.set('view', viewMode);
    setSearchParams(next, { replace: true });
  };

  const figureAliasesById = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const fig of siteIndex?.figures ?? []) {
      map.set(fig.id, fig.aliases);
    }
    return map;
  }, [siteIndex]);

  const availableEras = useMemo(() => {
    if (!siteIndex) return [];
    const seen = new Set<EventEra>();
    for (const ev of siteIndex.events) seen.add(ev.era);
    return ERA_ORDER.filter((era) => seen.has(era));
  }, [siteIndex]);

  const availableCategories = useMemo(() => {
    if (!siteIndex) return [];
    const seen = new Set<EventCategory>();
    for (const ev of siteIndex.events) seen.add(ev.category);
    return CATEGORY_ORDER.filter((cat) => seen.has(cat));
  }, [siteIndex]);

  const filteredAndSorted = useMemo(() => {
    if (!siteIndex) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = siteIndex.events.filter((ev) => {
      if (selectedEra !== 'all' && ev.era !== selectedEra) return false;
      if (selectedCategory !== 'all' && ev.category !== selectedCategory) {
        return false;
      }
      if (selectedStatus === 'contested') {
        if (
          ev.statusBreakdown.contested +
            ev.statusBreakdown.weakened +
            ev.statusBreakdown.collapsed ===
          0
        ) {
          return false;
        }
      } else if (selectedStatus === 'keystone') {
        if (ev.counts.keystones === 0) return false;
      }
      if (q) {
        const figureTerms = ev.figures.flatMap((f) => [
          f.name,
          f.id,
          ...(figureAliasesById.get(f.id) ?? []),
        ]);
        const hay = [
          ev.title,
          ev.subtitle,
          ev.englishTitle ?? '',
          ev.dateDisplay,
          ev.region,
          ev.summary,
          ev.coreQuestion,
          ...ev.tags,
          ...figureTerms,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return sortEventSummaries(filtered, sortMode);
  }, [
    siteIndex,
    searchQuery,
    selectedEra,
    selectedCategory,
    selectedStatus,
    sortMode,
    figureAliasesById,
  ]);

  const returnContext = useMemo(
    () => ({
      label: '史实档案馆',
      to: `${location.pathname}${location.search}`,
    }),
    [location.pathname, location.search],
  );

  if (error) {
    return (
      <div className="archival-card rounded-xl p-8 text-center space-y-2 border-[#F5C2C2] dark:border-[#F87171]/40">
        <p className="text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
          档案数据加载失败
        </p>
        <p className="text-xs text-[var(--fw-ink-muted)]">{error}</p>
      </div>
    );
  }

  if (!siteIndex) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="archival-card rounded-xl p-6 h-72 animate-pulse bg-[var(--fw-surface-alt)]/40"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="archive-catalog-view">
      {/* Search, Sort, View & Multi-Facet Filters */}
      <div className="archival-card rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--fw-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => updateParam('q', e.target.value)}
              placeholder="检索历史事件、核心争点、历史人物（含别名）、时代地域或标签…"
              data-testid="archive-search-input"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg text-sm bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none focus:border-[var(--fw-border-strong)]"
            />
          </div>

          {/* Sort & Density Controls */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-xs text-[var(--fw-ink-secondary)]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[var(--fw-ink-muted)]" />
              <span className="sr-only">排序方式</span>
              <select
                value={sortMode}
                onChange={(e) => updateParam('sort', e.target.value)}
                data-testid="archive-sort-select"
                className="bg-transparent text-[var(--fw-ink)] font-medium focus:outline-none cursor-pointer"
              >
                {(Object.keys(ARCHIVE_SORT_LABELS) as ArchiveSortMode[]).map(
                  (mode) => (
                    <option key={mode} value={mode}>
                      {ARCHIVE_SORT_LABELS[mode]}
                    </option>
                  ),
                )}
              </select>
            </label>

            <div className="inline-flex items-center rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => updateParam('view', 'grid')}
                data-testid="archive-view-grid"
                aria-pressed={viewMode === 'grid'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>详览</span>
              </button>
              <button
                type="button"
                onClick={() => updateParam('view', 'compact')}
                data-testid="archive-view-compact"
                aria-pressed={viewMode === 'compact'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'compact'
                    ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>紧凑</span>
              </button>
            </div>
          </div>
        </div>

        {/* Era, Category & Status Filter Pills */}
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--fw-ink-muted)] font-medium mr-1 inline-flex items-center gap-1">
              <Layers className="w-3.5 h-3.5" />
              <span>时代：</span>
            </span>
            <FilterPill
              active={selectedEra === 'all'}
              onClick={() => updateParam('era', 'all')}
              label="全部时代"
            />
            {availableEras.map((era) => (
              <FilterPill
                key={era}
                active={selectedEra === era}
                onClick={() => updateParam('era', era)}
                label={ERA_LABELS[era]}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--fw-ink-muted)] font-medium mr-1 inline-flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5" />
              <span>专题：</span>
            </span>
            <FilterPill
              active={selectedCategory === 'all'}
              onClick={() => updateParam('cat', 'all')}
              label="全部分类"
            />
            {availableCategories.map((cat) => (
              <FilterPill
                key={cat}
                active={selectedCategory === cat}
                onClick={() => updateParam('cat', cat)}
                label={CATEGORY_LABELS[cat]}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-dashed border-[var(--fw-border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--fw-ink-muted)] font-medium mr-1 inline-flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>状态：</span>
              </span>
              <FilterPill
                active={selectedStatus === 'all'}
                onClick={() => updateParam('status', 'all')}
                label="全部结论"
              />
              <FilterPill
                active={selectedStatus === 'contested'}
                onClick={() => updateParam('status', 'contested')}
                label="含争议结论"
              />
              <FilterPill
                active={selectedStatus === 'keystone'}
                onClick={() => updateParam('status', 'keystone')}
                label="含高危承重基石"
              />
            </div>

            <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
              命中 {filteredAndSorted.length} / {siteIndex.events.length} 件档案
            </span>
          </div>
        </div>
      </div>

      {/* Results List */}
      {siteIndex.events.length === 0 ? (
        <div
          data-testid="archive-empty-state"
          className="archival-card rounded-xl p-10 sm:p-12 text-center space-y-3"
        >
          <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
            当前公开库暂无史实条目
          </h2>
          <p className="text-sm text-[var(--fw-ink-secondary)] max-w-md mx-auto leading-relaxed">
            {searchQuery.trim()
              ? '当前公开库为空（0 条记录），暂无可匹配的检索结果。'
              : '当前公开库为空（0 项事件、0 条史料、0 条论据、0 项结论）。'}
          </p>
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] cursor-pointer"
            >
              清空检索
            </button>
          )}
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="archival-card rounded-xl p-12 text-center space-y-3">
          <p className="text-sm text-[var(--fw-ink-secondary)]">
            当前检索或筛选条件下未找到匹配的历史事件档案。
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] cursor-pointer"
          >
            清空全部筛选条件
          </button>
        </div>
      ) : viewMode === 'compact' ? (
        <div data-testid="events-grid" className="space-y-2.5">
          {filteredAndSorted.map((ev) => (
            <EventCard
              key={ev.id}
              event={ev}
              compact
              showHotBadge={sortMode === 'hot' || ev.featured}
              referenceGeneratedAt={siteIndex.generatedAt}
              returnContext={returnContext}
            />
          ))}
        </div>
      ) : (
        <div
          data-testid="events-grid"
          className="grid grid-cols-1 lg:grid-cols-2 gap-6"
        >
          {filteredAndSorted.map((ev) => (
            <EventCard
              key={ev.id}
              event={ev}
              showHotBadge={sortMode === 'hot' || ev.featured}
              referenceGeneratedAt={siteIndex.generatedAt}
              returnContext={returnContext}
            />
          ))}
        </div>
      )}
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
