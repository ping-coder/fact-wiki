import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  GitMerge,
  Info,
  LayoutGrid,
  List,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  compareChronicleSortKeys,
  formatYearDisplay,
  formatYearShort,
  getCenturyBucket,
  getDecadeBucket,
  parseYearSlug,
  type CompiledChronicle,
  type CompiledChronicleEntry,
  type CompiledEventSummary,
  type CompiledYearStat,
  type EventCategory,
  type EventEra,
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
  ERA_ORDER,
  TIMELINE_SCOPE_META,
  formatPct,
} from '../lib/labels';

type ChronicleMode = 'grouped' | 'stream';
type DensityMode = 'standard' | 'compact';
type StatusFilter = 'all' | 'contested' | 'keystone';

function pickDefaultChronicleYear(yearStats: readonly CompiledYearStat[]): number | null {
  if (yearStats.length === 0) return null;
  const coreYears = yearStats.filter(
    (y) => y.coreEventCount > 0 || y.coreNodeCount > 0,
  );
  const pool = coreYears.length > 0 ? coreYears : yearStats;
  const sorted = [...pool].sort(
    (a, b) =>
      b.coreEventCount - a.coreEventCount ||
      b.coreNodeCount - a.coreNodeCount ||
      b.year - a.year,
  );
  return sorted[0]?.year ?? null;
}

function extractMonthLabel(sortKey: string): string {
  const rem = sortKey.trim().replace(/^-?\d{1,6}[-/T\s.]?/, '');
  const m = rem.match(/^(\d{2})/);
  if (!m) return '未详月';
  const monthNum = Number(m[1]);
  if (monthNum >= 1 && monthNum <= 12) {
    return `${monthNum} 月`;
  }
  return '未详月';
}

export function ChronicleView() {
  const { year: rawYearParam } = useParams<{ year?: string }>();
  const { siteIndex, error: indexError } = useArchiveContext();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [chronicle, setChronicle] = useState<CompiledChronicle | null>(null);
  const [chronicleError, setChronicleError] = useState<string | null>(null);
  const [jumpInput, setJumpInput] = useState('');
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [openDecades, setOpenDecades] = useState<Record<string, boolean>>({});
  const [spanExpanded, setSpanExpanded] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetchChronicle()
      .then((data) => {
        if (active) setChronicle(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setChronicleError(
            err instanceof Error ? err.message : '加载跨事件编年索引失败',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen]);

  const parsedSlug = useMemo(
    () => (rawYearParam !== undefined ? parseYearSlug(rawYearParam) : null),
    [rawYearParam],
  );
  const currentYear = parsedSlug?.valid ? parsedSlug.year : null;

  // Reset manual span toggle whenever the navigated year changes
  useEffect(() => {
    setSpanExpanded(null);
  }, [currentYear]);

  useEffect(() => {
    if (currentYear !== null) {
      document.title = `${formatYearDisplay(currentYear)} · 编年体 · 史鉴 FactWiki`;
    } else {
      document.title = '编年体 · 通鉴导读 · 史鉴 FactWiki';
    }
  }, [currentYear]);

  const viewMode: ChronicleMode =
    searchParams.get('view') === 'stream' ? 'stream' : 'grouped';
  const density: DensityMode =
    searchParams.get('density') === 'compact' ? 'compact' : 'standard';
  const includeContext = searchParams.get('context') === '1';
  const selectedEra = (searchParams.get('era') as EventEra | null) ?? 'all';
  const selectedCentury = searchParams.get('century') ?? 'all';
  const catFilter = (searchParams.get('cat') as EventCategory | null) ?? 'all';
  const figureFilter = searchParams.get('figure') ?? 'all';
  const statusParam = searchParams.get('status');
  const statusFilter: StatusFilter =
    statusParam === 'contested' || statusParam === 'keystone'
      ? statusParam
      : 'all';
  const searchQuery = searchParams.get('q') ?? '';

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(searchParams);
      if (
        !value ||
        value === 'all' ||
        (key === 'view' && value === 'grouped') ||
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

  const defaultYear = useMemo(
    () => pickDefaultChronicleYear(siteIndex?.yearStats ?? []),
    [siteIndex],
  );

  // Visible yearStats on axis (hide non-core-only years when context=0)
  const axisCandidateStats = useMemo(() => {
    if (!siteIndex) return [];
    return siteIndex.yearStats.filter((ys) => {
      if (includeContext) return true;
      return ys.coreEventCount > 0 || ys.coreNodeCount > 0;
    });
  }, [siteIndex, includeContext]);

  const availableEras = useMemo(() => {
    const seen = new Set<EventEra>();
    for (const ys of axisCandidateStats) seen.add(ys.era);
    return ERA_ORDER.filter((era) => seen.has(era));
  }, [axisCandidateStats]);

  const availableCenturies = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; startYear: number }
    >();
    for (const ys of axisCandidateStats) {
      if (selectedEra !== 'all' && ys.era !== selectedEra) continue;
      const c = getCenturyBucket(ys.year);
      if (!map.has(c.key)) {
        map.set(c.key, { key: c.key, label: c.label, startYear: c.startYear });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.startYear - b.startYear);
  }, [axisCandidateStats, selectedEra]);

  const filteredAxisStats = useMemo(() => {
    return axisCandidateStats.filter((ys) => {
      if (selectedEra !== 'all' && ys.era !== selectedEra) return false;
      if (
        selectedCentury !== 'all' &&
        getCenturyBucket(ys.year).key !== selectedCentury
      ) {
        return false;
      }
      return true;
    });
  }, [axisCandidateStats, selectedEra, selectedCentury]);

  const maxCoreEventsInAxis = useMemo(
    () => Math.max(1, ...filteredAxisStats.map((ys) => ys.coreEventCount)),
    [filteredAxisStats],
  );

  const decadeGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        startYear: number;
        items: CompiledYearStat[];
      }
    >();
    for (const ys of filteredAxisStats) {
      const b = getDecadeBucket(ys.year);
      const grp = map.get(b.key) ?? {
        key: b.key,
        label: b.label,
        startYear: b.startYear,
        items: [],
      };
      grp.items.push(ys);
      map.set(b.key, grp);
    }
    return Array.from(map.values()).sort((a, b) => a.startYear - b.startYear);
  }, [filteredAxisStats]);

  // Auto-open current year's decade group (and all groups if <= 3 decades)
  useEffect(() => {
    if (decadeGroups.length === 0) return;
    if (decadeGroups.length <= 3) {
      const allOpen: Record<string, boolean> = {};
      for (const g of decadeGroups) allOpen[g.key] = true;
      setOpenDecades(allOpen);
      return;
    }
    if (currentYear !== null) {
      const curKey = getDecadeBucket(currentYear).key;
      setOpenDecades((prev) => ({ ...prev, [curKey]: true }));
    }
  }, [decadeGroups, currentYear]);

  const eventById = useMemo(
    () =>
      new Map<string, CompiledEventSummary>(
        (siteIndex?.events ?? []).map((e) => [e.id, e]),
      ),
    [siteIndex],
  );

  const figureById = useMemo(
    () => new Map((siteIndex?.figures ?? []).map((f) => [f.id, f] as const)),
    [siteIndex],
  );

  const availableCategories = useMemo(() => {
    const seen = new Set<EventCategory>();
    for (const ev of siteIndex?.events ?? []) seen.add(ev.category);
    return CATEGORY_ORDER.filter((c) => seen.has(c));
  }, [siteIndex]);

  // Filter helpers for events & entries in `currentYear`
  const matchesEventFilter = useCallback(
    (ev: CompiledEventSummary): boolean => {
      if (catFilter !== 'all' && ev.category !== catFilter) return false;
      if (
        figureFilter !== 'all' &&
        !ev.figures.some((f) => f.id === figureFilter)
      ) {
        return false;
      }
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
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const hay = [
          ev.title,
          ev.subtitle,
          ev.dateDisplay,
          ev.coreQuestion,
          ...ev.tags,
          ...ev.figures.map((f) => f.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    },
    [catFilter, figureFilter, statusFilter, searchQuery],
  );

  const matchesEntryFilter = useCallback(
    (entry: CompiledChronicleEntry): boolean => {
      if (catFilter !== 'all' && entry.eventCategory !== catFilter) return false;
      if (figureFilter !== 'all' && !entry.figureIds.includes(figureFilter)) {
        return false;
      }
      const ev = eventById.get(entry.eventId);
      if (ev) {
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
      }
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const figNames = entry.figureIds
          .map((fid) => figureById.get(fid)?.name ?? fid)
          .join(' ');
        const hay = [
          entry.title,
          entry.summary,
          entry.eventTitle,
          entry.dateDisplay,
          entry.phase,
          figNames,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    },
    [catFilter, figureFilter, statusFilter, searchQuery, eventById, figureById],
  );

  const {
    coreEventsForYear,
    spanEventsForYear,
    coreEntriesForYear,
    nonCoreEntriesForYear,
    streamEntriesForYear,
    startEventsWithoutNodes,
  } = useMemo(() => {
    if (!siteIndex || currentYear === null) {
      return {
        coreEventsForYear: [] as CompiledEventSummary[],
        spanEventsForYear: [] as CompiledEventSummary[],
        coreEntriesForYear: [] as CompiledChronicleEntry[],
        nonCoreEntriesForYear: [] as CompiledChronicleEntry[],
        streamEntriesForYear: [] as CompiledChronicleEntry[],
        startEventsWithoutNodes: [] as CompiledEventSummary[],
      };
    }

    const coreEvs = siteIndex.events.filter(
      (ev) => ev.coreYears.includes(currentYear) && matchesEventFilter(ev),
    );
    const spanEvs = siteIndex.events.filter(
      (ev) =>
        ev.startYear < currentYear &&
        (ev.endYear ?? ev.startYear) >= currentYear &&
        !ev.coreYears.includes(currentYear) &&
        matchesEventFilter(ev),
    );

    const allYearEntries = (chronicle?.entries ?? [])
      .filter((e) => e.year === currentYear && matchesEntryFilter(e))
      .sort(compareChronicleSortKeys);

    const coreEnt = allYearEntries.filter((e) => e.scope === 'core');
    const nonCoreEnt = allYearEntries.filter((e) => e.scope !== 'core');
    const streamEnt = includeContext ? allYearEntries : coreEnt;

    const coreEntryEventIds = new Set(coreEnt.map((e) => e.eventId));
    const startWithoutNodes = coreEvs.filter(
      (ev) => ev.startYear === currentYear && !coreEntryEventIds.has(ev.id),
    );

    return {
      coreEventsForYear: coreEvs,
      spanEventsForYear: spanEvs,
      coreEntriesForYear: coreEnt,
      nonCoreEntriesForYear: nonCoreEnt,
      streamEntriesForYear: streamEnt,
      startEventsWithoutNodes: startWithoutNodes,
    };
  }, [
    siteIndex,
    currentYear,
    chronicle,
    includeContext,
    matchesEventFilter,
    matchesEntryFilter,
  ]);

  // Group stream entries by month when density === 'compact'
  const groupedStreamByMonth = useMemo(() => {
    const map = new Map<string, CompiledChronicleEntry[]>();
    for (const entry of streamEntriesForYear) {
      const label = extractMonthLabel(entry.sortKey);
      const list = map.get(label) ?? [];
      list.push(entry);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [streamEntriesForYear]);

  const navigateToYear = useCallback(
    (y: number) => {
      setMobileDrawerOpen(false);
      navigate(`/archive/chronicle/${y}${location.search}`);
    },
    [navigate, location.search],
  );

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = parseYearSlug(jumpInput);
    if (!res.valid) {
      setJumpError('请输入有效非零年份（如 1906、-260 或 260bce）');
      return;
    }
    setJumpError(null);
    setJumpInput('');
    navigateToYear(res.year);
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
        <div className="h-16 rounded-xl bg-[var(--fw-surface-alt)] animate-pulse" />
        <div className="h-80 rounded-xl bg-[var(--fw-surface-alt)] animate-pulse" />
      </div>
    );
  }

  // Empty corpus state
  if (siteIndex.events.length === 0) {
    return (
      <div
        data-testid="chronicle-empty-state"
        className="archival-card rounded-xl p-10 sm:p-12 text-center space-y-4"
      >
        <div className="w-12 h-12 mx-auto rounded-lg bg-[var(--fw-surface-alt)] border border-[var(--fw-border-strong)] flex items-center justify-center font-serif-editorial text-xl font-bold text-[#1D4ED8] dark:text-[#93C5FD]">
          年
        </div>
        <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold text-[var(--fw-ink)]">
          当前公开库暂无编年史实条目
        </h2>
        <p className="text-sm text-[var(--fw-ink-secondary)] max-w-md mx-auto leading-relaxed">
          当前公开库为空（0 件档案、0 条时间轴节点）。首批史实档案发布后，编年通鉴将自动生成年份热力轴与跨事件编年流。
        </p>
        <Link
          to="/archive"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#991B1B] text-[#FAF7F2] text-xs font-semibold"
        >
          <span>返回史实档案馆</span>
        </Link>
      </div>
    );
  }

  // Route without `:year` redirects to densest core year
  if (rawYearParam === undefined && defaultYear !== null) {
    return (
      <Navigate
        to={`/archive/chronicle/${defaultYear}${location.search}`}
        replace
      />
    );
  }

  // Normalize alias year slugs (e.g., 260bce -> -260, 0079 -> 79)
  if (parsedSlug?.valid && parsedSlug.needsRedirect) {
    return (
      <Navigate
        to={`/archive/chronicle/${parsedSlug.canonicalSlug}${location.search}`}
        replace
      />
    );
  }

  // Invalid year slug (abc, 0, 0bce, 1906.5) — render graceful in-page fallback
  if (rawYearParam !== undefined && parsedSlug && !parsedSlug.valid) {
    return (
      <div
        data-testid="chronicle-invalid-year"
        className="max-w-3xl mx-auto py-12 text-center"
      >
        <div className="archival-card rounded-xl p-8 space-y-4">
          <h2 className="font-serif-editorial text-2xl font-bold text-[#991B1B] dark:text-[#FCA5A5]">
            无效的公历年份参数
          </h2>
          <p className="text-sm text-[var(--fw-ink-secondary)]">
            无法解析年份「
            <code className="font-mono-tabular">{rawYearParam}</code>
            」。历史公历不含 0 年；公元前请使用负数或{' '}
            <code className="font-mono-tabular">260bce</code>（如{' '}
            <code className="font-mono-tabular">-260</code>），公元后请使用正整数（如{' '}
            <code className="font-mono-tabular">1906</code>）。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {defaultYear !== null && (
              <Link
                to={`/archive/chronicle/${defaultYear}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#991B1B] text-[#FAF7F2] text-xs font-semibold"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>前往焦点年份（{formatYearDisplay(defaultYear)}）</span>
              </Link>
            )}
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

  const activeYear = currentYear ?? defaultYear ?? 1906;
  const axisYears = filteredAxisStats.map((ys) => ys.year);
  const activeAxisIdx = axisYears.indexOf(activeYear);
  const prevAxisYear =
    activeAxisIdx > 0
      ? axisYears[activeAxisIdx - 1]!
      : axisYears.filter((y) => y < activeYear).slice(-1)[0] ?? null;
  const nextAxisYear =
    activeAxisIdx >= 0 && activeAxisIdx < axisYears.length - 1
      ? axisYears[activeAxisIdx + 1]!
      : axisYears.find((y) => y > activeYear) ?? null;

  const isSpanOpen =
    spanExpanded ??
    (coreEventsForYear.length === 0 && spanEventsForYear.length > 0);

  const returnCtx: ReturnContext = {
    label: `编年体·${formatYearDisplay(activeYear)}`,
    to: `${location.pathname}${location.search}`,
  };

  // Helper: pick up to 3 display figures for a chronicle stream entry
  const getStreamDisplayFigures = (entry: CompiledChronicleEntry) => {
    const ev = eventById.get(entry.eventId);
    const evFigById = new Map((ev?.figures ?? []).map((f) => [f.id, f] as const));
    let ids = entry.figureIds;
    if (entry.figuresInherited && ev) {
      const prots = ev.figures
        .filter((f) => f.role === 'protagonist')
        .map((f) => f.id);
      const keys = ev.figures
        .filter((f) => f.role === 'key_participant')
        .slice(0, 2)
        .map((f) => f.id);
      ids = [...prots, ...keys];
      if (ids.length === 0) ids = entry.figureIds;
    }
    const items = ids.map((fid) => ({
      id: fid,
      name:
        evFigById.get(fid)?.name ?? figureById.get(fid)?.name ?? fid,
    }));
    return {
      visible: items.slice(0, 3),
      overflow: Math.max(0, items.length - 3),
    };
  };

  const renderAxisContent = () => (
    <div className="space-y-3.5">
      {/* Year Quick-Jump Form */}
      <form
        onSubmit={handleJumpSubmit}
        data-testid="chronicle-year-jump-form"
        className="space-y-1.5"
      >
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={jumpInput}
            onChange={(e) => {
              setJumpInput(e.target.value);
              if (jumpError) setJumpError(null);
            }}
            placeholder="跳转年份（如 1906 / -260）"
            data-testid="chronicle-year-jump-input"
            aria-label="输入公历年份快速跳转"
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none focus:border-[var(--fw-border-strong)]"
          />
          <button
            type="submit"
            className="px-2.5 py-1.5 rounded-lg bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] text-xs font-semibold shrink-0 cursor-pointer"
          >
            跳转
          </button>
        </div>
        {jumpError && (
          <p className="text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
            {jumpError}
          </p>
        )}
      </form>

      {/* Decade-Folded Heat Axis */}
      {decadeGroups.length === 0 ? (
        <p className="text-xs text-[var(--fw-ink-muted)] py-4 text-center">
          当前时代／世纪筛选下暂无年份记录。
        </p>
      ) : (
        <div className="space-y-2">
          {decadeGroups.map((group) => {
            const isOpen = Boolean(openDecades[group.key]);
            const totalEventsInDecade = group.items.reduce(
              (s, i) => s + i.coreEventCount,
              0,
            );
            return (
              <div key={group.key} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenDecades((prev) => ({
                      ...prev,
                      [group.key]: !isOpen,
                    }))
                  }
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--fw-paper)] hover:bg-[var(--fw-surface-alt)] border border-[var(--fw-border)] text-xs font-semibold text-[var(--fw-ink)] cursor-pointer"
                >
                  <span className="font-mono-tabular">{group.label}</span>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                    <span>
                      {group.items.length}年 · {totalEventsInDecade}件次
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {isOpen && (
                  <div className="space-y-1 pl-1">
                    {group.items.map((ys) => {
                      const isActive = ys.year === activeYear;
                      const heatPct = Math.max(
                        12,
                        Math.round(
                          (ys.coreEventCount / maxCoreEventsInAxis) * 100,
                        ),
                      );
                      const isNonCoreOnly =
                        ys.coreEventCount === 0 && ys.coreNodeCount === 0;
                      const nonCoreTotal =
                        ys.contextNodeCount + ys.historiographyNodeCount;

                      return (
                        <button
                          key={ys.year}
                          type="button"
                          onClick={() => navigateToYear(ys.year)}
                          data-testid={`chronicle-year-btn-${ys.year}`}
                          aria-current={isActive ? 'true' : undefined}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer space-y-1 ${
                            isActive
                              ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold shadow-xs'
                              : 'hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular font-bold">
                              {formatYearShort(ys.year)}
                            </span>
                            <span
                              className={`font-mono-tabular text-[11px] ${
                                isActive
                                  ? 'text-[#FEE2E2]'
                                  : 'text-[var(--fw-ink-muted)]'
                              }`}
                            >
                              {isNonCoreOnly
                                ? `史料/背景 ${nonCoreTotal}节`
                                : `${ys.coreEventCount}件 / ${ys.coreNodeCount}节`}
                            </span>
                          </div>
                          {!isNonCoreOnly && (
                            <div
                              className={`h-1 w-full rounded-full overflow-hidden ${
                                isActive
                                  ? 'bg-white/25'
                                  : 'bg-[var(--fw-surface-alt)]'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full ${
                                  isActive
                                    ? 'bg-[#FAF7F2]'
                                    : 'bg-[#991B1B]/70 dark:bg-[#F87171]/75'
                                }`}
                                style={{ width: `${heatPct}%` }}
                              />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5" data-testid="chronicle-view">
      {/* Level 1: Era & Century Filter Bar */}
      <div
        data-testid="chronicle-era-bar"
        className="archival-card rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--fw-ink-muted)] font-medium">时代：</span>
            <SmallPill
              active={selectedEra === 'all'}
              onClick={() => updateParam('era', 'all')}
              label="全部"
            />
            {availableEras.map((era) => (
              <SmallPill
                key={era}
                active={selectedEra === era}
                onClick={() => updateParam('era', era)}
                label={ERA_LABELS[era]}
              />
            ))}
          </div>

          {availableCenturies.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--fw-ink-muted)] font-medium">
                世纪：
              </span>
              <SmallPill
                active={selectedCentury === 'all'}
                onClick={() => updateParam('century', 'all')}
                label="全部"
              />
              {availableCenturies.map((c) => (
                <SmallPill
                  key={c.key}
                  active={selectedCentury === c.key}
                  onClick={() => updateParam('century', c.key)}
                  label={c.label}
                />
              ))}
            </div>
          )}
        </div>

        <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
          已收载 {filteredAxisStats.length} 个年份坐标
        </span>
      </div>

      {/* Mobile Sticky Stepper & Drawer Trigger (< lg) */}
      <div className="lg:hidden sticky top-[calc(4rem+var(--fw-preview-banner-height,0px))] z-20 -mx-4 px-4 py-2 bg-[var(--fw-paper)]/95 backdrop-blur-md border-y border-[var(--fw-border)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            disabled={prevAxisYear === null}
            onClick={() => prevAxisYear !== null && navigateToYear(prevAxisYear)}
            aria-label="上一年"
            className="p-1.5 rounded-lg border border-[var(--fw-border)] bg-[var(--fw-surface)] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-serif-editorial font-bold text-sm text-[var(--fw-ink)] px-2 truncate">
            {formatYearDisplay(activeYear)}
          </span>
          <button
            type="button"
            disabled={nextAxisYear === null}
            onClick={() => nextAxisYear !== null && navigateToYear(nextAxisYear)}
            aria-label="下一年"
            className="p-1.5 rounded-lg border border-[var(--fw-border)] bg-[var(--fw-surface)] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          data-testid="chronicle-mobile-drawer-btn"
          className="px-3 py-1.5 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] text-xs font-medium text-[var(--fw-ink)] shrink-0 cursor-pointer"
        >
          年份热力轴
        </button>
      </div>

      {/* Main 2-Column Chronicle Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Level 2: Desktop Sticky Decade-Folded Heat Axis */}
        <aside
          aria-label="编年年份热力轴"
          data-testid="chronicle-year-axis"
          className="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-[calc(4.75rem+var(--fw-preview-banner-height,0px))] lg:max-h-[calc(100vh-5.75rem-var(--fw-preview-banner-height,0px))] lg:overflow-y-auto archival-card rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between text-xs pb-2 border-b border-[var(--fw-border)]">
            <span className="font-serif-editorial font-bold text-sm text-[var(--fw-ink)]">
              编年热力轴
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
              {includeContext ? '含史料生成' : '核心史实年'}
            </span>
          </div>
          {renderAxisContent()}
        </aside>

        {/* Level 3: Right Dual-View Workspace */}
        <div className="lg:col-span-8 xl:col-span-9 min-w-0 space-y-5">
          {/* Year Header + Controls */}
          <div className="archival-card rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#991B1B] dark:text-[#FCA5A5]">
                  {getCenturyBucket(activeYear).label} ·{' '}
                  {getDecadeBucket(activeYear).label}
                </div>
                <h2
                  data-testid="chronicle-year-heading"
                  className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]"
                >
                  {formatYearDisplay(activeYear)}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {/* Dual View Switcher */}
                <div className="inline-flex items-center rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateParam('view', 'grouped')}
                    data-testid="chronicle-view-grouped"
                    className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-colors ${
                      viewMode === 'grouped'
                        ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold'
                        : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                    }`}
                  >
                    按事件分组
                  </button>
                  <button
                    type="button"
                    onClick={() => updateParam('view', 'stream')}
                    data-testid="chronicle-view-stream"
                    className={`px-2.5 py-1.5 rounded-md cursor-pointer transition-colors ${
                      viewMode === 'stream'
                        ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold'
                        : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]'
                    }`}
                  >
                    通鉴编年流
                  </button>
                </div>

                {/* Density Switcher */}
                <div className="inline-flex items-center rounded-lg border border-[var(--fw-border)] bg-[var(--fw-paper)] p-0.5">
                  <button
                    type="button"
                    onClick={() => updateParam('density', 'standard')}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md cursor-pointer ${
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
                    className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md cursor-pointer ${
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
            </div>

            {/* Secondary Filters + Isolation Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-xs pt-3 border-t border-dashed border-[var(--fw-border)]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--fw-ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => updateParam('q', e.target.value)}
                  placeholder="检索本年档案或节点…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)] placeholder:text-[var(--fw-ink-muted)] focus:outline-none"
                />
              </div>

              <select
                value={catFilter}
                onChange={(e) => updateParam('cat', e.target.value)}
                aria-label="按专题分类筛选"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
              >
                <option value="all">全部专题分类</option>
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>

              <select
                value={figureFilter}
                onChange={(e) => updateParam('figure', e.target.value)}
                aria-label="按涉及人物筛选"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[var(--fw-ink)]"
              >
                <option value="all">全部涉及人物</option>
                {siteIndex.figures.map((fig) => (
                  <option key={fig.id} value={fig.id}>
                    {fig.name} ({fig.totalEventCount}件)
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

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]">
                <input
                  type="checkbox"
                  checked={includeContext}
                  onChange={(e) =>
                    updateParam('context', e.target.checked ? '1' : '0')
                  }
                  data-testid="chronicle-context-toggle"
                  className="rounded border-[var(--fw-border-strong)] accent-[#991B1B]"
                />
                <span>显示史料形成与背景对照节点</span>
              </label>

              {figureFilter !== 'all' && figureById.has(figureFilter) && (
                <Link
                  to={`/archive/figures/${figureFilter}?year=${activeYear}`}
                  className="inline-flex items-center gap-1 text-[#991B1B] dark:text-[#FCA5A5] font-medium hover:underline"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    直达「{figureById.get(figureFilter)!.name}」纪传体专页
                  </span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              )}
            </div>
          </div>

          {chronicleError && (
            <div className="rounded-xl border border-[#F5C2C2] dark:border-[#F87171]/40 bg-[#FEF2F2]/60 dark:bg-[#991B1B]/15 px-4 py-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              跨事件编年节点加载失败：{chronicleError}
            </div>
          )}

          {/* Isolation Notice Banner when context=0 and non-core nodes exist for activeYear */}
          {!includeContext && nonCoreEntriesForYear.length > 0 && (
            <div
              data-testid="chronicle-context-notice"
              className="rounded-xl border border-[#BFDBFE] dark:border-[#60A5FA]/35 bg-[#EFF6FF]/75 dark:bg-[#1D4ED8]/16 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1D4ED8] dark:text-[#93C5FD]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Info className="w-4 h-4 shrink-0" />
                <span className="leading-relaxed">
                  本年另有{' '}
                  <strong className="font-mono-tabular">
                    {nonCoreEntriesForYear.length}
                  </strong>{' '}
                  条史料形成／背景对照节点已隔离（不混入当年主体史实流）。
                </span>
              </div>
              <button
                type="button"
                onClick={() => updateParam('context', '1')}
                data-testid="chronicle-context-expand-btn"
                className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>展开查看</span>
              </button>
            </div>
          )}

          {/* VIEW 1: Event-Grouped Mode */}
          {viewMode === 'grouped' ? (
            <div className="space-y-6" data-testid="chronicle-grouped-panel">
              {/* Primary: 本年核心史实档案 */}
              {coreEventsForYear.length > 0 ? (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--fw-ink-secondary)]">
                      本年核心史实档案（{coreEventsForYear.length} 件）
                    </span>
                    <span className="font-mono-tabular text-[var(--fw-ink-muted)]">
                      {coreEntriesForYear.length} 条主体史实节点
                    </span>
                  </div>

                  <div className="space-y-4">
                    {coreEventsForYear.map((ev) => {
                      const evCoreNodes = coreEntriesForYear.filter(
                        (e) => e.eventId === ev.id,
                      );
                      return (
                        <article
                          key={ev.id}
                          data-testid={`chronicle-event-card-${ev.id}`}
                          className="archival-card rounded-xl p-4 sm:p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded border font-medium ${CATEGORY_META[ev.category].bgClass} ${CATEGORY_META[ev.category].textClass} ${CATEGORY_META[ev.category].borderClass}`}
                              >
                                {CATEGORY_META[ev.category].label}
                              </span>
                              <span className="font-mono-tabular text-[#991B1B] dark:text-[#FCA5A5] font-medium">
                                {ev.dateDisplay}
                              </span>
                              <PreviewDraftBadge isDraft={ev.isPreviewDraft} />
                            </div>
                            <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                              均置信 {formatPct(ev.avgConclusionConfidence)} ·{' '}
                              {ev.counts.keystones} 基石
                            </span>
                          </div>

                          <div className="space-y-1">
                            <h3 className="font-serif-editorial text-lg sm:text-xl font-bold text-[var(--fw-ink)]">
                              <Link
                                to={`/event/${ev.id}`}
                                state={{ returnContext: returnCtx }}
                                className="hover:text-[#991B1B] dark:hover:text-[#FCA5A5] transition-colors"
                              >
                                {ev.title}
                              </Link>
                            </h3>
                            {density === 'standard' && (
                              <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] line-clamp-2">
                                {ev.coreQuestion}
                              </p>
                            )}
                          </div>

                          {/* Embedded Core Nodes for Year Y */}
                          {evCoreNodes.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-dashed border-[var(--fw-border)]">
                              {evCoreNodes.map((node) => (
                                <div
                                  key={node.entryId}
                                  className="rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] px-3 py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 font-mono-tabular text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
                                      <span>{node.dateDisplay}</span>
                                      <span className="text-[var(--fw-ink-muted)]">
                                        · {node.evidenceCount} 条论据支撑
                                      </span>
                                    </div>
                                    <div className="font-semibold text-[var(--fw-ink)]">
                                      {node.title}
                                    </div>
                                    {density === 'standard' && (
                                      <p className="text-[var(--fw-ink-secondary)] line-clamp-2 leading-relaxed">
                                        {node.summary}
                                      </p>
                                    )}
                                  </div>
                                  <Link
                                    to={`/event/${ev.id}?tab=timeline&entry=${encodeURIComponent(node.entryId)}`}
                                    state={{ returnContext: returnCtx }}
                                    data-testid={`chronicle-node-link-${node.entryId}`}
                                    className="inline-flex items-center gap-1 font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0 self-start sm:self-center"
                                  >
                                    <span>定位至时间轴</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </Link>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Card Footer */}
                          <div className="pt-2 border-t border-[var(--fw-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ev.figures.slice(0, 3).map((fig) => (
                                <Link
                                  key={fig.id}
                                  to={`/archive/figures/${fig.id}?year=${activeYear}`}
                                  className="px-2 py-0.5 rounded-full bg-[var(--fw-paper)] border border-[var(--fw-border)] hover:border-[#991B1B] text-[11px] text-[var(--fw-ink-secondary)] hover:text-[#991B1B] dark:hover:text-[#FCA5A5]"
                                >
                                  {fig.name}
                                </Link>
                              ))}
                            </div>
                            <div className="flex items-center gap-3">
                              <Link
                                to={`/event/${ev.id}?tab=graph`}
                                state={{ returnContext: returnCtx }}
                                className="inline-flex items-center gap-1 text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)]"
                              >
                                <GitMerge className="w-3.5 h-3.5" />
                                <span>图谱</span>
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
                </section>
              ) : (
                <div
                  data-testid="chronicle-no-core-events"
                  className="archival-card rounded-xl p-6 text-center text-sm text-[var(--fw-ink-secondary)]"
                >
                  {formatYearDisplay(activeYear)}暂无标注为主体发生年的核心史实档案。
                </div>
              )}

              {/* Collapsible Span Events (auto-expanded when primary is empty, e.g. 1908) */}
              {spanEventsForYear.length > 0 && (
                <section
                  data-testid="chronicle-span-section"
                  className="rounded-xl border border-[var(--fw-border)] bg-[var(--fw-surface)]/80"
                >
                  <button
                    type="button"
                    onClick={() => setSpanExpanded(!isSpanOpen)}
                    data-testid="chronicle-span-toggle"
                    aria-expanded={isSpanOpen}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--fw-ink)] cursor-pointer"
                  >
                    <span>
                      跨年延续档案（{spanEventsForYear.length} 件 — 跨度覆盖{' '}
                      {formatYearDisplay(activeYear)}）
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        isSpanOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isSpanOpen && (
                    <div
                      data-testid="chronicle-span-list"
                      className="px-4 pb-4 pt-2 border-t border-[var(--fw-border)] space-y-2.5"
                    >
                      {spanEventsForYear.map((ev) => (
                        <Link
                          key={ev.id}
                          to={`/event/${ev.id}`}
                          state={{ returnContext: returnCtx }}
                          data-testid={`chronicle-span-event-${ev.id}`}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] hover:border-[var(--fw-border-strong)] transition-colors text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-serif-editorial text-sm font-bold text-[var(--fw-ink)] truncate">
                              {ev.title}
                            </div>
                            <div className="text-[var(--fw-ink-muted)] truncate">
                              {ev.coreQuestion}
                            </div>
                          </div>
                          <span className="font-mono-tabular text-[11px] text-[#991B1B] dark:text-[#FCA5A5] shrink-0">
                            {ev.dateDisplay}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Context & Historiography Section (when toggle ON) */}
              {includeContext && nonCoreEntriesForYear.length > 0 && (
                <section
                  data-testid="chronicle-context-section"
                  className="space-y-3"
                >
                  <div className="text-xs font-semibold text-[#1D4ED8] dark:text-[#93C5FD] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      史料形成与背景对照（{nonCoreEntriesForYear.length} 条节点）
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {nonCoreEntriesForYear.map((entry) => {
                      const sMeta = TIMELINE_SCOPE_META[entry.scope];
                      return (
                        <article
                          key={`${entry.eventId}-${entry.entryId}`}
                          data-testid={`chronicle-context-entry-${entry.entryId}`}
                          className="archival-card rounded-xl p-4 space-y-2 text-xs"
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
                              className="inline-flex items-center gap-1 font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:underline"
                            >
                              <span>定位至时间轴</span>
                              <ArrowRight className="w-3 h-3" />
                            </Link>
                          </div>
                          <h4 className="font-serif-editorial text-sm sm:text-base font-bold text-[var(--fw-ink)]">
                            {entry.title}
                          </h4>
                          <p className="text-[var(--fw-ink-secondary)] leading-relaxed">
                            {entry.summary}
                          </p>
                          <div className="text-[11px] text-[var(--fw-ink-muted)]">
                            所属档案：{entry.eventTitle} · {entry.phase}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          ) : (
            /* VIEW 2: Chronicle Stream Mode (通鉴编年流 — 跨事件月日混排) */
            <div className="space-y-5" data-testid="chronicle-stream-panel">
              {streamEntriesForYear.length === 0 ? (
                <div className="archival-card rounded-xl p-8 text-center text-sm text-[var(--fw-ink-secondary)]">
                  {formatYearDisplay(activeYear)}在当前筛选下暂无可展示的细化时间轴节点。
                </div>
              ) : density === 'compact' ? (
                <div className="space-y-5">
                  {groupedStreamByMonth.map(([monthLabel, entries]) => (
                    <section key={monthLabel} className="space-y-2">
                      <div className="flex items-center gap-2 text-xs font-mono-tabular font-bold text-[var(--fw-ink-secondary)]">
                        <span className="px-2 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border)]">
                          {monthLabel}
                        </span>
                        <div className="flex-1 h-px bg-[var(--fw-border)]" />
                      </div>
                      <div className="space-y-2">
                        {entries.map((entry) => {
                          const sMeta = TIMELINE_SCOPE_META[entry.scope];
                          return (
                            <div
                              key={`${entry.eventId}-${entry.entryId}`}
                              data-testid={`chronicle-stream-entry-${entry.entryId}`}
                              className="archival-card rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-tabular font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                                    {entry.dateDisplay}
                                  </span>
                                  {entry.scope !== 'core' && (
                                    <span
                                      className={`px-1.5 py-0.2 rounded-full border text-[10px] ${sMeta.bgClass} ${sMeta.textClass} ${sMeta.borderClass}`}
                                    >
                                      {sMeta.shortLabel}
                                    </span>
                                  )}
                                  <span
                                    className={`px-1.5 py-0.2 rounded border text-[10px] ${CATEGORY_META[entry.eventCategory].bgClass} ${CATEGORY_META[entry.eventCategory].textClass} ${CATEGORY_META[entry.eventCategory].borderClass}`}
                                  >
                                    {CATEGORY_META[entry.eventCategory].label}
                                  </span>
                                </div>
                                <div className="font-serif-editorial text-sm font-bold text-[var(--fw-ink)]">
                                  {entry.title}
                                </div>
                                <div className="text-[11px] text-[var(--fw-ink-muted)] truncate">
                                  {entry.eventTitle} · {entry.evidenceCount} 论据
                                </div>
                              </div>
                              <Link
                                to={`/event/${entry.eventId}?tab=timeline&entry=${encodeURIComponent(entry.entryId)}`}
                                state={{ returnContext: returnCtx }}
                                className="inline-flex items-center gap-1 font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0"
                              >
                                <span>定位至时间轴</span>
                                <ArrowRight className="w-3 h-3" />
                              </Link>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="relative pl-6 sm:pl-7 space-y-3.5 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-px before:bg-[var(--fw-border-strong)]">
                  {streamEntriesForYear.map((entry) => {
                    const sMeta = TIMELINE_SCOPE_META[entry.scope];
                    const figs = getStreamDisplayFigures(entry);
                    return (
                      <article
                        key={`${entry.eventId}-${entry.entryId}`}
                        data-testid={`chronicle-stream-entry-${entry.entryId}`}
                        className="relative archival-card rounded-xl p-4 sm:p-5 space-y-2.5 text-xs"
                      >
                        <span
                          className={`absolute -left-[21px] sm:-left-[25px] top-5 w-3 h-3 rounded-full border-2 border-[var(--fw-paper)] ${
                            entry.scope === 'core'
                              ? 'bg-[#991B1B] dark:bg-[#F87171]'
                              : 'bg-[#1D4ED8] dark:bg-[#60A5FA]'
                          }`}
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-tabular font-semibold text-[#991B1B] dark:text-[#FCA5A5] inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {entry.dateDisplay}
                            </span>
                            {entry.scope !== 'core' && (
                              <span
                                className={`px-2 py-0.2 rounded-full border font-medium text-[10px] ${sMeta.bgClass} ${sMeta.textClass} ${sMeta.borderClass}`}
                              >
                                {sMeta.shortLabel}
                              </span>
                            )}
                          </div>
                          <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)] inline-flex items-center gap-1">
                            <FileText className="w-3 h-3" />
                            <span>{entry.evidenceCount} 论据支撑</span>
                          </span>
                        </div>

                        <h3 className="font-serif-editorial text-base sm:text-lg font-bold text-[var(--fw-ink)]">
                          {entry.title}
                        </h3>
                        <p className="text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                          {entry.summary}
                        </p>

                        <div className="pt-2 border-t border-dashed border-[var(--fw-border)] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <Link
                              to={`/event/${entry.eventId}`}
                              state={{ returnContext: returnCtx }}
                              className={`px-2 py-0.5 rounded border font-medium hover:opacity-85 ${CATEGORY_META[entry.eventCategory].bgClass} ${CATEGORY_META[entry.eventCategory].textClass} ${CATEGORY_META[entry.eventCategory].borderClass}`}
                            >
                              {entry.eventTitle}
                            </Link>
                            {figs.visible.map((f) => (
                              <Link
                                key={f.id}
                                to={`/archive/figures/${f.id}?year=${activeYear}`}
                                className="px-2 py-0.5 rounded-full bg-[var(--fw-paper)] border border-[var(--fw-border)] text-[11px] text-[var(--fw-ink-secondary)] hover:border-[#991B1B] hover:text-[#991B1B] dark:hover:text-[#FCA5A5]"
                              >
                                {f.name}
                              </Link>
                            ))}
                            {figs.overflow > 0 && (
                              <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                                +{figs.overflow}
                              </span>
                            )}
                          </div>

                          <Link
                            to={`/event/${entry.eventId}?tab=timeline&entry=${encodeURIComponent(entry.entryId)}`}
                            state={{ returnContext: returnCtx }}
                            data-testid={`chronicle-stream-link-${entry.entryId}`}
                            className="inline-flex items-center gap-1 font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:underline shrink-0"
                          >
                            <span>定位至时间轴</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Strip for events starting in activeYear without core timeline nodes */}
              {startEventsWithoutNodes.length > 0 && (
                <div className="rounded-xl border border-[var(--fw-border)] bg-[var(--fw-surface)] p-4 space-y-2 text-xs">
                  <div className="font-semibold text-[var(--fw-ink-secondary)]">
                    本年起算但无细化节点的档案（{startEventsWithoutNodes.length}）
                  </div>
                  <div className="space-y-1.5">
                    {startEventsWithoutNodes.map((ev) => (
                      <Link
                        key={ev.id}
                        to={`/event/${ev.id}`}
                        state={{ returnContext: returnCtx }}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--fw-paper)] border border-[var(--fw-border)] hover:border-[var(--fw-border-strong)]"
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
                </div>
              )}
            </div>
          )}

          {/* Prev / Next Year Footer */}
          <div className="pt-4 border-t border-[var(--fw-border)] flex items-center justify-between gap-3 text-xs">
            {prevAxisYear !== null ? (
              <button
                type="button"
                onClick={() => navigateToYear(prevAxisYear)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] font-medium cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>上一有记录年：{formatYearDisplay(prevAxisYear)}</span>
              </button>
            ) : (
              <span />
            )}

            {nextAxisYear !== null ? (
              <button
                type="button"
                onClick={() => navigateToYear(nextAxisYear)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] font-medium cursor-pointer"
              >
                <span>下一有记录年：{formatYearDisplay(nextAxisYear)}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <span />
            )}
          </div>
        </div>
      </div>

      {/* Mobile Bottom Sheet Drawer for Year Heat Axis */}
      {mobileDrawerOpen && (
        <div
          data-testid="chronicle-year-drawer"
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/65 flex items-end lg:hidden"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-label="编年年份热力轴"
            className="w-full max-h-[75vh] bg-[var(--fw-surface)] border-t border-[var(--fw-border-strong)] rounded-t-2xl p-4 flex flex-col gap-3 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--fw-border)]">
              <span className="font-serif-editorial font-bold text-base text-[var(--fw-ink)]">
                编年年份热力轴
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="关闭年份热力抽屉"
                className="p-1.5 rounded-md hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderAxisContent()}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function SmallPill({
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
      className={`px-2 py-0.5 rounded-full border transition-colors cursor-pointer whitespace-nowrap ${
        active
          ? 'bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] border-transparent font-semibold'
          : 'bg-[var(--fw-paper)] text-[var(--fw-ink-secondary)] border-[var(--fw-border)] hover:border-[var(--fw-border-strong)]'
      }`}
    >
      {label}
    </button>
  );
}
