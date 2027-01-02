import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  GitMerge,
  Info,
  LayoutGrid,
  List,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  compareChronicleSortKeys,
  formatFigureAgeForYear,
  formatYearDisplay,
  formatYearShort,
  getDecadeBucket,
  type CompiledChronicle,
  type CompiledChronicleEntry,
  type CompiledEventSummary,
  type CompiledFigureSummary,
  type EventCategory,
  type FigureRole,
} from '@factwiki/schema';
import { PreviewDraftBadge } from '@preview-controls';
import { useArchiveContext } from '../components/ArchiveLayout';
import type { ReturnContext } from '../components/EventCard';
import { fetchChronicle } from '../lib/data';
import {
  CATEGORY_LABELS,
  CATEGORY_META,
  CATEGORY_ORDER,
  ERA_LABELS,
  FIGURE_ROLE_META,
  TIMELINE_SCOPE_META,
  formatPct,
} from '../lib/labels';

type ReadMode = 'single' | 'all';
type DensityMode = 'standard' | 'compact';
type StatusFilter = 'all' | 'contested' | 'keystone';

interface StageOption {
  key: string;
  label: string;
  startYear: number;
  endYear: number;
}

interface AxisGroup {
  key: string;
  label: string;
  years: number[];
}

export function FigureDetailView() {
  const { figureId } = useParams<{ figureId: string }>();
  const { siteIndex, error: indexError } = useArchiveContext();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [chronicle, setChronicle] = useState<CompiledChronicle | null>(null);
  const [chronicleError, setChronicleError] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [expandedEventNodes, setExpandedEventNodes] = useState<
    Record<string, boolean>
  >({});
  const [spanOpenByYear, setSpanOpenByYear] = useState<Record<number, boolean>>(
    {},
  );
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [spyActiveYear, setSpyActiveYear] = useState<number | null>(null);
  const programmaticScrollUntilRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    fetchChronicle()
      .then((data) => {
        if (active) setChronicle(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setChronicleError(
            err instanceof Error ? err.message : '加载编年节点失败',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen]);

  const figure = useMemo<CompiledFigureSummary | null>(() => {
    if (!siteIndex || !figureId) return null;
    return siteIndex.figures.find((f) => f.id === figureId) ?? null;
  }, [siteIndex, figureId]);

  useEffect(() => {
    if (figure) {
      document.title = `${figure.name} · 纪传体 · 史鉴 FactWiki`;
    } else if (siteIndex) {
      document.title = '人物未收载 · 纪传体 · 史鉴 FactWiki';
    }
  }, [figure, siteIndex]);

  const readMode: ReadMode =
    searchParams.get('mode') === 'all' ? 'all' : 'single';
  const density: DensityMode =
    searchParams.get('density') === 'compact' ? 'compact' : 'standard';
  const roleFilter = (searchParams.get('role') as FigureRole | null) ?? 'all';
  const catFilter = (searchParams.get('cat') as EventCategory | null) ?? 'all';
  const statusParam = searchParams.get('status');
  const statusFilter: StatusFilter =
    statusParam === 'contested' || statusParam === 'keystone'
      ? statusParam
      : 'all';
  const searchQuery = searchParams.get('q') ?? '';
  const selectedStageKey = searchParams.get('stage') ?? 'all';
  const includeContext = searchParams.get('context') === '1';
  const rawYearParam = searchParams.get('year');

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(searchParams);
      if (
        !value ||
        (key !== 'mode' && value === 'all') ||
        (key === 'mode' && value === 'single') ||
        (key === 'density' && value === 'standard') ||
        (key === 'context' && value === '0')
      ) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // All events mentioning this figure
  const figureAllEvents = useMemo(() => {
    if (!siteIndex || !figure) return [];
    return siteIndex.events.filter((ev) =>
      ev.figures.some((f) => f.id === figure.id),
    );
  }, [siteIndex, figure]);

  const availableCategories = useMemo(() => {
    const seen = new Set<EventCategory>();
    for (const ev of figureAllEvents) seen.add(ev.category);
    return CATEGORY_ORDER.filter((c) => seen.has(c));
  }, [figureAllEvents]);

  // Filtered events by role / category / status / search query
  const filteredEvents = useMemo(() => {
    if (!figure) return [];
    const q = searchQuery.trim().toLowerCase();
    return figureAllEvents.filter((ev) => {
      const figRef = ev.figures.find((f) => f.id === figure.id);
      if (!figRef) return false;
      if (roleFilter !== 'all' && figRef.role !== roleFilter) return false;
      if (catFilter !== 'all' && ev.category !== catFilter) return false;
      if (statusFilter === 'contested') {
        if (
          ev.statusBreakdown.contested +
            ev.statusBreakdown.weakened +
            ev.statusBreakdown.collapsed ===
          0
        ) {
          return false;
        }
      } else if (statusFilter === 'keystone') {
        if (ev.counts.keystones === 0) return false;
      }
      if (q) {
        const hay = [
          ev.title,
          ev.subtitle,
          ev.dateDisplay,
          ev.coreQuestion,
          ...ev.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [figureAllEvents, figure, roleFilter, catFilter, statusFilter, searchQuery]);

  const filteredEventIdSet = useMemo(
    () => new Set(filteredEvents.map((e) => e.id)),
    [filteredEvents],
  );

  // Chronicle entries for this figure within filtered events
  const figureChronicleEntries = useMemo(() => {
    if (!chronicle || !figure) return [];
    return chronicle.entries.filter(
      (entry) =>
        filteredEventIdSet.has(entry.eventId) &&
        entry.figureIds.includes(figure.id),
    );
  }, [chronicle, figure, filteredEventIdSet]);

  // Life-stage options (from figure.lifeStages or auto-decades)
  const stageOptions = useMemo<StageOption[]>(() => {
    if (!figure) return [];
    if (figure.lifeStages && figure.lifeStages.length > 0) {
      return figure.lifeStages.map((s, idx) => ({
        key: `stage-${idx}`,
        label: `${s.label} (${formatYearShort(s.startYear)}–${formatYearShort(s.endYear ?? figure.endYear)})`,
        startYear: s.startYear,
        endYear: s.endYear ?? Math.max(figure.endYear, s.startYear),
      }));
    }
    const decades = new Map<string, StageOption>();
    for (const ev of figureAllEvents) {
      for (const y of ev.coreYears) {
        const b = getDecadeBucket(y);
        if (!decades.has(b.key)) {
          decades.set(b.key, {
            key: b.key,
            label: b.label,
            startYear: b.startYear,
            endYear: b.endYear,
          });
        }
      }
    }
    return Array.from(decades.values()).sort(
      (a, b) => a.startYear - b.startYear,
    );
  }, [figure, figureAllEvents]);

  const activeStage = useMemo(
    () => stageOptions.find((s) => s.key === selectedStageKey) ?? null,
    [stageOptions, selectedStageKey],
  );

  // Matched years & counts per year
  const { matchedYears, yearCountMap } = useMemo(() => {
    const counts = new Map<number, number>();
    const eventYearsSet = new Map<number, Set<string>>();

    for (const ev of filteredEvents) {
      for (const y of ev.coreYears) {
        let set = eventYearsSet.get(y);
        if (!set) {
          set = new Set();
          eventYearsSet.set(y, set);
        }
        set.add(ev.id);
      }
    }

    for (const entry of figureChronicleEntries) {
      if (!includeContext && entry.scope !== 'core') continue;
      let set = eventYearsSet.get(entry.year);
      if (!set) {
        set = new Set();
        eventYearsSet.set(entry.year, set);
      }
      set.add(entry.eventId);
    }

    const years = Array.from(eventYearsSet.keys())
      .filter((y) => {
        if (!activeStage) return true;
        return y >= activeStage.startYear && y <= activeStage.endYear;
      })
      .sort((a, b) => a - b);

    for (const y of years) {
      counts.set(y, eventYearsSet.get(y)?.size ?? 0);
    }

    return { matchedYears: years, yearCountMap: counts };
  }, [filteredEvents, figureChronicleEntries, includeContext, activeStage]);

  // Selected year resolution
  const parsedYearParam = useMemo(() => {
    if (!rawYearParam) return null;
    const n = Number(rawYearParam);
    return Number.isSafeInteger(n) && n !== 0 ? n : null;
  }, [rawYearParam]);

  const defaultSelectedYear = useMemo(() => {
    if (matchedYears.length === 0) return null;
    // Prefer year with highest event count (tie-break: earliest or most dense)
    let best = matchedYears[0]!;
    let bestCount = -1;
    for (const y of matchedYears) {
      const c = yearCountMap.get(y) ?? 0;
      if (c > bestCount) {
        bestCount = c;
        best = y;
      }
    }
    return best;
  }, [matchedYears, yearCountMap]);

  const selectedYear = useMemo(() => {
    if (parsedYearParam !== null && matchedYears.includes(parsedYearParam)) {
      return parsedYearParam;
    }
    return defaultSelectedYear;
  }, [parsedYearParam, matchedYears, defaultSelectedYear]);

  // Auto-collapse grouping when matchedYears.length > 12
  const shouldCollapseAxis = matchedYears.length > 12;

  const axisGroups = useMemo<AxisGroup[]>(() => {
    if (!shouldCollapseAxis || !figure) {
      return matchedYears.length > 0
        ? [{ key: 'all', label: '全部年份', years: matchedYears }]
        : [];
    }

    if (figure.lifeStages && figure.lifeStages.length > 0) {
      const map = new Map<string, AxisGroup>();
      for (const y of matchedYears) {
        const idx = figure.lifeStages.findIndex(
          (s) =>
            y >= s.startYear &&
            y <= (s.endYear ?? Math.max(figure.endYear, s.startYear)),
        );
        if (idx >= 0) {
          const st = figure.lifeStages[idx]!;
          const key = `ls-${idx}`;
          const grp = map.get(key) ?? { key, label: st.label, years: [] };
          grp.years.push(y);
          map.set(key, grp);
        } else {
          const b = getDecadeBucket(y);
          const grp = map.get(b.key) ?? {
            key: b.key,
            label: b.label,
            years: [],
          };
          grp.years.push(y);
          map.set(b.key, grp);
        }
      }
      return Array.from(map.values());
    }

    const byDecade = new Map<string, AxisGroup>();
    for (const y of matchedYears) {
      const b = getDecadeBucket(y);
      const grp = byDecade.get(b.key) ?? {
        key: b.key,
        label: b.label,
        years: [],
      };
      grp.years.push(y);
      byDecade.set(b.key, grp);
    }
    return Array.from(byDecade.values());
  }, [shouldCollapseAxis, figure, matchedYears]);

  // Default open only the group containing selectedYear when > 12 years
  useEffect(() => {
    if (!shouldCollapseAxis || selectedYear === null) return;
    const activeGrp = axisGroups.find((g) => g.years.includes(selectedYear));
    if (activeGrp) {
      setOpenGroups((prev) => {
        if (Object.keys(prev).length === 0) {
          return { [activeGrp.key]: true };
        }
        return { ...prev, [activeGrp.key]: true };
      });
    }
  }, [shouldCollapseAxis, selectedYear, axisGroups]);

  // ScrollSpy in full-biography ('all') mode
  useEffect(() => {
    if (readMode !== 'all' || matchedYears.length === 0) {
      setSpyActiveYear(null);
      return;
    }
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < programmaticScrollUntilRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top,
          );
        const first = visible[0];
        if (first) {
          const yAttr = Number(first.target.getAttribute('data-year'));
          if (Number.isSafeInteger(yAttr) && yAttr !== 0) {
            setSpyActiveYear(yAttr);
          }
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 },
    );

    for (const y of matchedYears) {
      const el = document.getElementById(`fig-year-${y}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [readMode, matchedYears]);

  const handleSelectYear = useCallback(
    (y: number) => {
      setMobileDrawerOpen(false);
      updateParam('year', String(y));
      if (readMode === 'all') {
        setSpyActiveYear(y);
        programmaticScrollUntilRef.current = Date.now() + 750;
        const el = document.getElementById(`fig-year-${y}`);
        if (el) {
          const prefersReduced =
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          el.scrollIntoView({
            behavior: prefersReduced ? 'instant' : 'smooth',
            block: 'start',
          });
        }
      }
    },
    [readMode, updateParam],
  );

  const highlightedAxisYear =
    readMode === 'all' ? (spyActiveYear ?? selectedYear) : selectedYear;

  const allGroupsOpen =
    axisGroups.length > 0 && axisGroups.every((g) => Boolean(openGroups[g.key]));

  const toggleAllGroups = () => {
    const nextState = !allGroupsOpen;
    const map: Record<string, boolean> = {};
    for (const g of axisGroups) map[g.key] = nextState;
    setOpenGroups(map);
  };

  if (indexError) {
    return (
      <div className="archival-card rounded-xl p-8 text-center space-y-2 border-[#F5C2C2] dark:border-[#F87171]/40">
        <p className="text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
          档案索引加载失败
        </p>
        <p className="text-xs text-[var(--fw-ink-muted)]">{indexError}</p>
      </div>
    );
  }

  if (!siteIndex) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-xl bg-[var(--fw-surface-alt)] animate-pulse" />
        <div className="h-80 rounded-xl bg-[var(--fw-surface-alt)] animate-pulse" />
      </div>
    );
  }

  if (!figure) {
    return (
      <div
        data-testid="figure-not-found"
        className="max-w-3xl mx-auto py-12 text-center"
      >
        <div className="archival-card rounded-xl p-8 space-y-4">
          <h2 className="font-serif-editorial text-2xl font-bold text-[#991B1B] dark:text-[#FCA5A5]">
            未在纪传体名录中收载该人物
          </h2>
          <p className="text-sm text-[var(--fw-ink-secondary)]">
            未能找到人物标识「
            <code className="font-mono-tabular">{figureId}</code>
            」对应的公开史实记录。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/archive/figures"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#991B1B] text-[#FAF7F2] text-xs font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回人物名录</span>
            </Link>
            <Link
              to="/archive"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] text-[var(--fw-ink)] text-xs font-medium"
            >
              <span>返回全部档案</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sealChar = figure.name.trim().charAt(0) || '传';
  const startAge = formatFigureAgeForYear(
    figure.birthYear,
    figure.deathYear,
    figure.startYear,
  );
  const endAge = formatFigureAgeForYear(
    figure.birthYear,
    figure.deathYear,
    figure.endYear,
  );
  const totalEvidenceLinked = figureAllEvents.reduce(
    (s, e) => s + e.counts.evidence,
    0,
  );
  const totalSourcesLinked = figureAllEvents.reduce(
    (s, e) => s + e.counts.sources,
    0,
  );

  const selectedYearIdx =
    selectedYear !== null ? matchedYears.indexOf(selectedYear) : -1;
  const prevYear =
    selectedYearIdx > 0 ? matchedYears[selectedYearIdx - 1]! : null;
  const nextYear =
    selectedYearIdx >= 0 && selectedYearIdx < matchedYears.length - 1
      ? matchedYears[selectedYearIdx + 1]!
      : null;

  const yearsToRender =
    readMode === 'all'
      ? matchedYears
      : selectedYear !== null
        ? [selectedYear]
        : [];

  const renderYearAxisList = () => (
    <div className="space-y-3">
      {shouldCollapseAxis && (
        <div className="flex items-center justify-between text-[11px] pb-1.5 border-b border-[var(--fw-border)]">
          <span className="text-[var(--fw-ink-muted)]">
            共 {matchedYears.length} 个有记录年份（自动分组）
          </span>
          <button
            type="button"
            onClick={toggleAllGroups}
            data-testid="figure-axis-toggle-all"
            className="text-[#991B1B] dark:text-[#FCA5A5] font-medium hover:underline cursor-pointer"
          >
            {allGroupsOpen ? '折叠全部' : '展开全部'}
          </button>
        </div>
      )}

      {axisGroups.map((group) => {
        const isOpen = !shouldCollapseAxis || Boolean(openGroups[group.key]);
        return (
          <div key={group.key} className="space-y-1">
            {shouldCollapseAxis && (
              <button
                type="button"
                onClick={() =>
                  setOpenGroups((prev) => ({
                    ...prev,
                    [group.key]: !isOpen,
                  }))
                }
                data-testid={`figure-axis-group-${group.key}`}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-xs font-semibold text-[var(--fw-ink)] cursor-pointer"
              >
                <span className="truncate">{group.label}</span>
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] shrink-0">
                  <span>{group.years.length}年</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>
            )}

            {isOpen && (
              <div className="space-y-0.5 pl-1">
                {group.years.map((y, idx) => {
                  const prevY = idx > 0 ? group.years[idx - 1]! : null;
                  const gap = prevY !== null ? y - prevY : 0;
                  const count = yearCountMap.get(y) ?? 0;
                  const age = formatFigureAgeForYear(
                    figure.birthYear,
                    figure.deathYear,
                    y,
                  );
                  const isActive = highlightedAxisYear === y;
                  const dotCount = Math.min(5, Math.max(1, count));

                  return (
                    <div key={y}>
                      {gap > 3 && (
                        <div className="py-1 pl-3 text-[10px] font-mono-tabular text-[var(--fw-ink-muted)] select-none">
                          ⋮ 间隔 {gap} 年
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSelectYear(y)}
                        data-testid={`figure-year-btn-${y}`}
                        aria-current={isActive ? 'true' : undefined}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold shadow-xs'
                            : 'hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-tabular font-bold shrink-0">
                            {formatYearShort(y)}
                          </span>
                          {age && (
                            <span
                              title="按公历周岁推算（生日前/后一岁口径）"
                              className={`text-[11px] truncate ${
                                isActive
                                  ? 'text-[#FEE2E2]'
                                  : 'text-[var(--fw-ink-muted)]'
                              }`}
                            >
                              {age}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="inline-flex items-center gap-0.5"
                            aria-hidden="true"
                          >
                            {Array.from({ length: dotCount }).map((_, i) => (
                              <span
                                key={i}
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isActive
                                    ? 'bg-[#FAF7F2]'
                                    : 'bg-[#991B1B]/70 dark:bg-[#F87171]/70'
                                }`}
                              />
                            ))}
                          </span>
                          <span
                            className={`font-mono-tabular text-[11px] ${
                              isActive
                                ? 'text-[#FAF7F2]'
                                : 'text-[var(--fw-ink-muted)]'
                            }`}
                          >
                            {count}
                          </span>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="figure-detail-view">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-[var(--fw-ink-muted)]">
        <Link
          to="/archive/figures"
          className="inline-flex items-center gap-1 hover:text-[var(--fw-ink)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>纪传体 · 人物名录</span>
        </Link>
        <span>/</span>
        <span className="text-[var(--fw-ink-secondary)] font-medium">
          {figure.name}
        </span>
      </div>

      {/* Biographical Masthead */}
      <section
        data-testid="figure-masthead"
        className="archival-card rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <span
              className="w-14 h-14 rounded-lg bg-[#991B1B] text-[#FAF7F2] flex items-center justify-center relative shrink-0 shadow-sm"
              aria-hidden="true"
            >
              <span className="absolute inset-[4px] border border-[#FAF7F2]/65 rounded-[4px]" />
              <span className="font-serif-editorial text-2xl font-bold leading-none">
                {sealChar}
              </span>
            </span>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
                  {figure.name}
                </h2>
                {(figure.birthDisplay ||
                  figure.deathDisplay ||
                  figure.birthYear !== undefined) && (
                  <span className="font-mono-tabular text-xs sm:text-sm text-[var(--fw-ink-muted)]">
                    {figure.birthDisplay ??
                      (figure.birthYear !== undefined
                        ? formatYearDisplay(figure.birthYear)
                        : '生年待核')}
                    {' — '}
                    {figure.deathDisplay ??
                      (figure.deathYear !== undefined
                        ? formatYearDisplay(figure.deathYear)
                        : '卒年待核')}
                  </span>
                )}
              </div>

              {figure.aliases.length > 0 && (
                <div className="text-xs text-[var(--fw-ink-muted)]">
                  字号／别名：{figure.aliases.join('、')}
                </div>
              )}

              {figure.briefBio && (
                <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed max-w-3xl">
                  {figure.briefBio}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs font-mono-tabular shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]">
              {figure.eraLabel ?? ERA_LABELS[figure.era]}
            </span>
            {figure.protagonistEventCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#FEF2F2] dark:bg-[#991B1B]/25 border border-[#F5C2C2] dark:border-[#F87171]/35 text-[#991B1B] dark:text-[#FCA5A5] font-semibold">
                主传 {figure.protagonistEventCount} 件
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink-secondary)]">
              总计 {figure.totalEventCount} 件 · {totalSourcesLinked} 史料 ·{' '}
              {totalEvidenceLinked} 论据
            </span>
            {startAge && endAge && (
              <span
                title="按公历周岁推算（生日前/后一岁口径）"
                className="px-2.5 py-1 rounded-lg bg-[#FFFBEB] dark:bg-[#B45309]/18 border border-[#F4D58D] dark:border-[#FBBF24]/35 text-[#B45309] dark:text-[#FBBF24]"
              >
                站内覆盖：{formatYearShort(figure.startYear)}–
                {formatYearShort(figure.endYear)}（{startAge} 至 {endAge}）
              </span>
            )}
          </div>
        </div>

        {/* Life-Stage Quick-Jump Chips */}
        {stageOptions.length > 0 && (
          <div
            data-testid="figure-stage-chips"
            className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-[var(--fw-border)] text-xs"
          >
            <span className="text-[var(--fw-ink-muted)] font-medium mr-1">
              人生阶段：
            </span>
            <button
              type="button"
              onClick={() => updateParam('stage', 'all')}
              className={`px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                selectedStageKey === 'all'
                  ? 'bg-[#991B1B] text-[#FAF7F2] border-transparent font-semibold'
                  : 'bg-[var(--fw-paper)] text-[var(--fw-ink-secondary)] border-[var(--fw-border)] hover:border-[var(--fw-border-strong)]'
              }`}
            >
              全部阶段
            </button>
            {stageOptions.map((st) => (
              <button
                key={st.key}
                type="button"
                onClick={() => updateParam('stage', st.key)}
                className={`px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                  selectedStageKey === st.key
                    ? 'bg-[#991B1B] text-[#FAF7F2] border-transparent font-semibold'
                    : 'bg-[var(--fw-paper)] text-[var(--fw-ink-secondary)] border-[var(--fw-border)] hover:border-[var(--fw-border-strong)]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Mobile Horizontal Sticky Year Strip + Drawer Trigger (< lg) */}
      {matchedYears.length > 0 && (
        <div className="lg:hidden sticky top-[calc(4rem+var(--fw-preview-banner-height,0px))] z-20 -mx-4 px-4 py-2 bg-[var(--fw-paper)]/95 backdrop-blur-md border-y border-[var(--fw-border)] flex items-center gap-2">
          <div className="flex-1 min-w-0 overflow-x-auto max-w-full flex items-center gap-1.5 pb-0.5">
            {matchedYears.map((y) => {
              const isActive = highlightedAxisYear === y;
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => handleSelectYear(y)}
                  className={`px-2.5 py-1 rounded-full text-xs font-mono-tabular whitespace-nowrap shrink-0 border cursor-pointer ${
                    isActive
                      ? 'bg-[#991B1B] text-[#FAF7F2] border-transparent font-semibold'
                      : 'bg-[var(--fw-surface)] text-[var(--fw-ink-secondary)] border-[var(--fw-border)]'
                  }`}
                >
                  {formatYearShort(y)} ({yearCountMap.get(y) ?? 0})
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            data-testid="figure-mobile-year-drawer-btn"
            className="px-2.5 py-1 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] text-xs font-medium text-[var(--fw-ink)] shrink-0 cursor-pointer"
          >
            全部年份
          </button>
        </div>
      )}

      {/* Main 2-Column Biography Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Sticky Left Year Axis */}
        <aside
          aria-label="人物生平年份轴"
          data-testid="figure-year-axis"
          className="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-[calc(4.75rem+var(--fw-preview-banner-height,0px))] lg:max-h-[calc(100vh-5.75rem-var(--fw-preview-banner-height,0px))] lg:overflow-y-auto archival-card rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between text-xs pb-2 border-b border-[var(--fw-border)]">
            <span className="font-serif-editorial font-bold text-sm text-[var(--fw-ink)]">
              生平时间线
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
              {matchedYears.length} 个年份
            </span>
          </div>

          {matchedYears.length === 0 ? (
            <p className="text-xs text-[var(--fw-ink-muted)] py-4 text-center">
              当前筛选下暂无命中年份。
            </p>
          ) : (
            renderYearAxisList()
          )}
        </aside>

        {/* Right Event Workspace */}
        <div className="lg:col-span-8 xl:col-span-9 min-w-0 space-y-5">
          {/* Controls & Secondary Filters Bar */}
          <div className="archival-card rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {/* Single vs All Mode */}
                <div className="inline-flex items-center rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateParam('mode', 'single')}
                    data-testid="figure-mode-single"
                    className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                      readMode === 'single'
                        ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold'
                        : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                    }`}
                  >
                    单年聚焦
                  </button>
                  <button
                    type="button"
                    onClick={() => updateParam('mode', 'all')}
                    data-testid="figure-mode-all"
                    className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                      readMode === 'all'
                        ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold'
                        : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                    }`}
                  >
                    全传连读
                  </button>
                </div>

                {/* Density Toggle */}
                <div className="inline-flex items-center rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateParam('density', 'standard')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer ${
                      density === 'standard'
                        ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] font-semibold'
                        : 'text-[var(--fw-ink-secondary)]'
                    }`}
                  >
                    <LayoutGrid className="w-3 h-3" />
                    <span>详览</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateParam('density', 'compact')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer ${
                      density === 'compact'
                        ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] font-semibold'
                        : 'text-[var(--fw-ink-secondary)]'
                    }`}
                  >
                    <List className="w-3 h-3" />
                    <span>紧凑</span>
                  </button>
                </div>
              </div>

              {/* Context / Historiography Toggle */}
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]">
                <input
                  type="checkbox"
                  checked={includeContext}
                  onChange={(e) =>
                    updateParam('context', e.target.checked ? '1' : '0')
                  }
                  data-testid="figure-context-toggle"
                  className="rounded border-[var(--fw-border-strong)] accent-[#991B1B]"
                />
                <span>显示史料形成与背景对照</span>
              </label>
            </div>

            {/* Secondary Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-xs pt-2 border-t border-dashed border-[var(--fw-border)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--fw-ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => updateParam('q', e.target.value)}
                  placeholder="筛选该人物相关档案…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => updateParam('role', e.target.value)}
                aria-label="按人物角色筛选"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
              >
                <option value="all">全部角色</option>
                <option value="protagonist">仅传主 / 主角</option>
                <option value="key_participant">仅关键当事方</option>
                <option value="mentioned">仅关联 / 史源</option>
              </select>

              <select
                value={catFilter}
                onChange={(e) => updateParam('cat', e.target.value)}
                aria-label="按专题分类筛选"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
              >
                <option value="all">全部分类</option>
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => updateParam('status', e.target.value)}
                aria-label="按结论状态筛选"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
              >
                <option value="all">全部结论状态</option>
                <option value="contested">含争议结论</option>
                <option value="keystone">含高危承重基石</option>
              </select>
            </div>
          </div>

          {chronicleError && (
            <div className="rounded-xl border border-[#F5C2C2] dark:border-[#F87171]/40 bg-[#FEF2F2]/60 dark:bg-[#991B1B]/15 px-4 py-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              时间轴细化节点加载失败：{chronicleError}
            </div>
          )}

          {yearsToRender.length === 0 ? (
            <div className="archival-card rounded-xl p-10 text-center space-y-2">
              <p className="text-sm text-[var(--fw-ink-secondary)]">
                当前筛选条件下未找到该人物对应的历史档案。
              </p>
              <button
                type="button"
                onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}
                className="px-3 py-1.5 rounded-md border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] text-xs text-[var(--fw-ink)] cursor-pointer"
              >
                重置全部筛选
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {yearsToRender.map((y) => {
                const primaryEvents = filteredEvents.filter((ev) =>
                  ev.coreYears.includes(y),
                );
                const spanEvents = filteredEvents.filter(
                  (ev) =>
                    ev.startYear < y &&
                    (ev.endYear ?? ev.startYear) >= y &&
                    !ev.coreYears.includes(y),
                );
                const yearEntriesAll = figureChronicleEntries
                  .filter((en) => en.year === y)
                  .sort(compareChronicleSortKeys);
                const coreEntries = yearEntriesAll.filter(
                  (en) => en.scope === 'core',
                );
                const nonCoreEntries = yearEntriesAll.filter(
                  (en) => en.scope !== 'core',
                );

                const age = formatFigureAgeForYear(
                  figure.birthYear,
                  figure.deathYear,
                  y,
                );
                const isSpanOpen =
                  spanOpenByYear[y] ?? primaryEvents.length === 0;
                const returnCtx: ReturnContext = {
                  label: `纪传体·${figure.name} (${formatYearShort(y)})`,
                  to: `${location.pathname}${location.search}`,
                };

                return (
                  <section
                    key={y}
                    id={`fig-year-${y}`}
                    data-year={y}
                    data-testid={`figure-year-section-${y}`}
                    className="space-y-4 scroll-mt-[calc(5.25rem+var(--fw-preview-banner-height,0px))]"
                  >
                    {/* Year Heading */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--fw-border)]">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-serif-editorial text-xl sm:text-2xl font-bold text-[var(--fw-ink)]">
                          {formatYearDisplay(y)}
                        </h3>
                        {age && (
                          <span
                            data-testid={`figure-age-${y}`}
                            title="按公历周岁推算（生日前/后一岁口径）"
                            className="px-2.5 py-0.5 rounded-full text-xs font-mono-tabular font-semibold bg-[#FEF2F2] dark:bg-[#991B1B]/25 text-[#991B1B] dark:text-[#FCA5A5] border border-[#F5C2C2] dark:border-[#F87171]/35"
                          >
                            {age}
                          </span>
                        )}
                      </div>
                      <Link
                        to={`/archive/chronicle/${y}`}
                        className="text-xs text-[#1D4ED8] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                      >
                        <span>查看 {formatYearShort(y)} 年全站编年</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>

                    {/* Gentle Density Suggestion for Dense Years (>= 5 events) */}
                    {primaryEvents.length >= 5 && density === 'standard' && (
                      <div className="rounded-lg border border-[#BFDBFE] dark:border-[#60A5FA]/35 bg-[#EFF6FF]/70 dark:bg-[#1D4ED8]/15 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1D4ED8] dark:text-[#93C5FD]">
                        <span>
                          本年收载 {primaryEvents.length} 件档案，可切换「紧凑」密度以提升一屏总览效率。
                        </span>
                        <button
                          type="button"
                          onClick={() => updateParam('density', 'compact')}
                          className="font-semibold underline cursor-pointer"
                        >
                          切换紧凑视图
                        </button>
                      </div>
                    )}

                    {/* Primary Section: 本年发生 / 重要进展 */}
                    {primaryEvents.length > 0 && (
                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-[var(--fw-ink-secondary)]">
                          本年发生／重要进展（{primaryEvents.length} 件档案）
                        </div>

                        <div className="space-y-3.5">
                          {primaryEvents.map((ev) => {
                            const figRef = ev.figures.find(
                              (f) => f.id === figure.id,
                            );
                            const roleMeta = figRef
                              ? FIGURE_ROLE_META[figRef.role]
                              : FIGURE_ROLE_META.mentioned;
                            const evNodes = coreEntries.filter(
                              (en) => en.eventId === ev.id,
                            );
                            const expandKey = `${y}::${ev.id}`;
                            const isNodesExpanded = Boolean(
                              expandedEventNodes[expandKey],
                            );
                            const visibleNodes = isNodesExpanded
                              ? evNodes
                              : evNodes.slice(0, 2);

                            return (
                              <article
                                key={ev.id}
                                data-testid={`figure-event-card-${ev.id}`}
                                className="archival-card rounded-xl p-4 sm:p-5 space-y-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span
                                      className={`px-2 py-0.5 rounded-full border font-semibold ${roleMeta.bgClass} ${roleMeta.textClass} ${roleMeta.borderClass}`}
                                    >
                                      {figRef?.roleLabel ?? roleMeta.shortLabel}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded border font-medium ${CATEGORY_META[ev.category].bgClass} ${CATEGORY_META[ev.category].textClass} ${CATEGORY_META[ev.category].borderClass}`}
                                    >
                                      {CATEGORY_META[ev.category].label}
                                    </span>
                                    <PreviewDraftBadge isDraft={ev.isPreviewDraft} />
                                  </div>
                                  <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] shrink-0">
                                    {ev.dateDisplay} · 均置信{' '}
                                    {formatPct(ev.avgConclusionConfidence)} ·{' '}
                                    {ev.counts.keystones} 基石
                                  </span>
                                </div>

                                <div className="space-y-1">
                                  <h4 className="font-serif-editorial text-lg font-bold text-[var(--fw-ink)]">
                                    <Link
                                      to={`/event/${ev.id}`}
                                      state={{ returnContext: returnCtx }}
                                      className="hover:text-[#991B1B] dark:hover:text-[#FCA5A5] transition-colors"
                                    >
                                      {ev.title}
                                    </Link>
                                  </h4>
                                  {density === 'standard' && (
                                    <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] line-clamp-2 leading-relaxed">
                                      {ev.coreQuestion}
                                    </p>
                                  )}
                                </div>

                                {/* Embedded Core Timeline Nodes for Year Y */}
                                {density === 'standard' && evNodes.length > 0 && (
                                  <div className="space-y-2 pt-2 border-t border-dashed border-[var(--fw-border)]">
                                    {visibleNodes.map((node) => (
                                      <div
                                        key={node.entryId}
                                        className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0 space-y-0.5">
                                          <div className="font-mono-tabular text-[11px] text-[#991B1B] dark:text-[#FCA5A5] font-medium">
                                            {node.dateDisplay}
                                          </div>
                                          <div className="font-semibold text-[var(--fw-ink)]">
                                            {node.title}
                                          </div>
                                        </div>
                                        <Link
                                          to={`/event/${ev.id}?tab=timeline&entry=${encodeURIComponent(node.entryId)}`}
                                          state={{ returnContext: returnCtx }}
                                          data-testid={`figure-node-link-${node.entryId}`}
                                          className="inline-flex items-center gap-1 font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0"
                                        >
                                          <span>定位节点</span>
                                          <ArrowRight className="w-3 h-3" />
                                        </Link>
                                      </div>
                                    ))}
                                    {evNodes.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedEventNodes((prev) => ({
                                            ...prev,
                                            [expandKey]: !isNodesExpanded,
                                          }))
                                        }
                                        className="text-xs text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                                      >
                                        {isNodesExpanded
                                          ? '收起节点列表'
                                          : `展开其余 ${evNodes.length - 2} 条本年节点`}
                                      </button>
                                    )}
                                  </div>
                                )}

                                {/* Quick Actions */}
                                <div className="pt-2 border-t border-[var(--fw-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                                    {ev.counts.evidence} 论据 ·{' '}
                                    {ev.counts.conclusions} 结论
                                  </span>
                                  <div className="flex items-center gap-3">
                                    <Link
                                      to={`/event/${ev.id}?tab=graph`}
                                      state={{ returnContext: returnCtx }}
                                      className="inline-flex items-center gap-1 text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]"
                                    >
                                      <GitMerge className="w-3.5 h-3.5" />
                                      <span>论据图谱</span>
                                    </Link>
                                    <Link
                                      to={`/event/${ev.id}`}
                                      state={{ returnContext: returnCtx }}
                                      className="inline-flex items-center gap-1 font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline"
                                    >
                                      <span>进入考辨</span>
                                      <ArrowRight className="w-3.5 h-3.5" />
                                    </Link>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Collapsible Span Events */}
                    {spanEvents.length > 0 && (
                      <div className="rounded-xl border border-[var(--fw-border)] bg-[var(--fw-surface)]/70">
                        <button
                          type="button"
                          onClick={() =>
                            setSpanOpenByYear((prev) => ({
                              ...prev,
                              [y]: !isSpanOpen,
                            }))
                          }
                          className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--fw-ink-secondary)] cursor-pointer"
                        >
                          <span>
                            跨年持续中的关联档案（{spanEvents.length}）
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              isSpanOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isSpanOpen && (
                          <div className="px-4 pb-4 space-y-2 border-t border-[var(--fw-border)] pt-3">
                            {spanEvents.map((ev) => (
                              <Link
                                key={ev.id}
                                to={`/event/${ev.id}`}
                                state={{ returnContext: returnCtx }}
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] hover:border-[var(--fw-border-strong)] text-xs"
                              >
                                <span className="font-serif-editorial font-bold text-[var(--fw-ink)] truncate">
                                  {ev.title}
                                </span>
                                <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] shrink-0">
                                  {ev.dateDisplay}
                                </span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Context / Historiography Section or Isolation Notice */}
                    {nonCoreEntries.length > 0 && !includeContext && (
                      <div className="rounded-xl border border-[#BFDBFE] dark:border-[#60A5FA]/35 bg-[#EFF6FF]/65 dark:bg-[#1D4ED8]/14 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1D4ED8] dark:text-[#93C5FD]">
                        <span className="inline-flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            本年另有 {nonCoreEntries.length}{' '}
                            条史料形成／背景对照节点已隔离
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => updateParam('context', '1')}
                          className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>展开查看</span>
                        </button>
                      </div>
                    )}

                    {includeContext && nonCoreEntries.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="text-xs font-semibold text-[#1D4ED8] dark:text-[#93C5FD] inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            史料形成与背景对照（{nonCoreEntries.length}）
                          </span>
                        </div>
                        {nonCoreEntries.map((entry: CompiledChronicleEntry) => {
                          const sMeta = TIMELINE_SCOPE_META[entry.scope];
                          return (
                            <div
                              key={`${entry.eventId}-${entry.entryId}`}
                              className="archival-card rounded-xl p-4 space-y-1.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-full border font-medium ${sMeta.bgClass} ${sMeta.textClass} ${sMeta.borderClass}`}
                                  >
                                    {sMeta.shortLabel}
                                  </span>
                                  <span className="font-mono-tabular text-[var(--fw-ink-muted)] inline-flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    {entry.dateDisplay}
                                  </span>
                                </div>
                                <Link
                                  to={`/event/${entry.eventId}?tab=timeline&entry=${encodeURIComponent(entry.entryId)}`}
                                  state={{ returnContext: returnCtx }}
                                  className="text-[#991B1B] dark:text-[#FCA5A5] font-medium hover:underline inline-flex items-center gap-1"
                                >
                                  <span>定位至时间轴</span>
                                  <ArrowRight className="w-3 h-3" />
                                </Link>
                              </div>
                              <div className="font-serif-editorial text-sm font-bold text-[var(--fw-ink)]">
                                {entry.title}
                              </div>
                              <p className="text-[var(--fw-ink-secondary)] leading-relaxed">
                                {entry.summary}
                              </p>
                              <div className="text-[11px] text-[var(--fw-ink-muted)]">
                                所属档案：{entry.eventTitle}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {/* Single-Year Prev / Next Navigation Footer */}
          {readMode === 'single' && selectedYear !== null && (
            <div className="pt-4 border-t border-[var(--fw-border)] flex items-center justify-between gap-3 text-xs">
              {prevYear !== null ? (
                <button
                  type="button"
                  onClick={() => handleSelectYear(prevYear)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] font-medium cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>上一年：{formatYearDisplay(prevYear)}</span>
                </button>
              ) : (
                <span />
              )}

              {nextYear !== null ? (
                <button
                  type="button"
                  onClick={() => handleSelectYear(nextYear)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] font-medium cursor-pointer"
                >
                  <span>下一年：{formatYearDisplay(nextYear)}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <span />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom Sheet Drawer for All Years */}
      {mobileDrawerOpen && (
        <div
          data-testid="figure-year-drawer"
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/65 flex items-end lg:hidden"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-label="选择人物生平年份"
            className="w-full max-h-[75vh] bg-[var(--fw-surface)] border-t border-[var(--fw-border-strong)] rounded-t-2xl p-4 flex flex-col gap-3 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--fw-border)]">
              <span className="font-serif-editorial font-bold text-base text-[var(--fw-ink)]">
                {figure.name} · 全部年份（{matchedYears.length}）
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="关闭年份选择抽屉"
                className="p-1.5 rounded-md hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderYearAxisList()}</div>
          </div>
        </div>
      )}
    </div>
  );
}
