import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  FileSearch,
  GitMerge,
  History,
  MapPin,
  Scale,
  ShieldAlert,
  Tag,
  Users,
} from 'lucide-react';
import { simulateOverrides } from '@factwiki/engine';
import {
  sortEventFigureRefs,
  type CompiledEvent,
  type EvidenceStatus,
  type OverrideMap,
} from '@factwiki/schema';
import {
  EventNotFoundError,
  fetchCompiledEvent,
  toEventData,
} from '../lib/data';
import { CATEGORY_META, ERA_LABELS, FIGURE_ROLE_META } from '../lib/labels';
import { SandboxBar } from '../components/SandboxBar';
import { ConclusionsDashboard } from '../components/ConclusionsDashboard';
import { DagGraphView } from '../components/DagGraphView';
import { ChronologyView } from '../components/ChronologyView';
import { PerspectivesView } from '../components/PerspectivesView';
import { EvidenceDossierView } from '../components/EvidenceDossierView';
import { NodeInspectorDrawer } from '../components/NodeInspectorDrawer';
import type { ReturnContext } from '../components/EventCard';

type EventTab =
  | 'conclusions'
  | 'graph'
  | 'timeline'
  | 'perspectives'
  | 'evidence';

const VALID_TABS = new Set<EventTab>([
  'conclusions',
  'graph',
  'timeline',
  'perspectives',
  'evidence',
]);

function resolveEventTab(
  tabParam: string | null,
  entryParam: string | null,
): EventTab {
  if (tabParam && VALID_TABS.has(tabParam as EventTab)) {
    return tabParam as EventTab;
  }
  if (entryParam && entryParam.trim().length > 0) {
    return 'timeline';
  }
  return 'conclusions';
}

export function EventPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [compiled, setCompiled] = useState<CompiledEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFoundEmptyArchive, setNotFoundEmptyArchive] = useState(false);
  const [overrides, setOverrides] = useState<OverrideMap>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const tabParam = searchParams.get('tab');
  const entryParam = searchParams.get('entry')?.trim() || null;
  const nodeParam = searchParams.get('node')?.trim() || null;

  const activeTab = resolveEventTab(tabParam, entryParam);

  const returnContext = useMemo<ReturnContext>(() => {
    const state = location.state as { returnContext?: ReturnContext } | null;
    if (state?.returnContext?.label && state.returnContext.to) {
      return state.returnContext;
    }
    return { label: '史实档案馆', to: '/archive' };
  }, [location.state]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setCompiled(null);
    setError(null);
    setNotFoundEmptyArchive(false);
    setOverrides({});
    setSelectedNodeId(null);

    fetchCompiledEvent(id)
      .then((data) => {
        if (active) {
          setCompiled(data);
          document.title = `${data.event.title} · 史鉴 FactWiki`;
        }
      })
      .catch((err: unknown) => {
        if (active) {
          document.title = '条目不存在 · 史鉴 FactWiki';
          if (err instanceof EventNotFoundError) {
            setNotFoundEmptyArchive(err.emptyArchive);
            setError(err.message);
          } else {
            setError(err instanceof Error ? err.message : '加载事件档案失败');
          }
        }
      });

    return () => {
      active = false;
    };
  }, [id]);

  // Sync ?node=<id> deep link cleanly when compiled data loads
  useEffect(() => {
    if (!compiled || !nodeParam) return;
    const exists =
      compiled.evidence.some((e) => e.id === nodeParam) ||
      compiled.claims.some((c) => c.id === nodeParam);
    if (exists) {
      setSelectedNodeId(nodeParam);
    }
  }, [compiled, nodeParam]);

  const handleCloseDrawer = useCallback(() => {
    setSelectedNodeId(null);
    if (searchParams.has('node')) {
      const next = new URLSearchParams(searchParams);
      next.delete('node');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Close drawer on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCloseDrawer]);

  const handleSelectTab = useCallback(
    (nextTab: EventTab) => {
      const next = new URLSearchParams(searchParams);
      if (nextTab === 'conclusions') {
        next.delete('tab');
      } else {
        next.set('tab', nextTab);
      }
      if (nextTab !== 'timeline') {
        next.delete('entry');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const eventData = useMemo(
    () => (compiled ? toEventData(compiled) : null),
    [compiled],
  );

  const evidenceMap = useMemo(
    () => new Map((compiled?.evidence ?? []).map((e) => [e.id, e])),
    [compiled],
  );

  // LIVE in-browser @factwiki/engine Truth Maintenance evaluation
  const impactReport = useMemo(() => {
    if (!eventData) return null;
    return simulateOverrides(eventData, overrides);
  }, [eventData, overrides]);

  const sortedFigures = useMemo(
    () => sortEventFigureRefs(compiled?.event.figures ?? []),
    [compiled?.event.figures],
  );

  const handleSetEvidenceStatus = (
    evidenceId: string,
    status: EvidenceStatus | null,
  ) => {
    setOverrides((prev) => {
      const ev = evidenceMap.get(evidenceId);
      const next: OverrideMap = { ...prev };
      if (status === null || (ev && status === ev.status)) {
        delete next[evidenceId];
      } else {
        next[evidenceId] = { status };
      }
      return next;
    });
  };

  const handleTriggerMostLethal = () => {
    const lethalId = compiled?.fragility.mostLethalEvidenceId;
    if (!lethalId) return;
    setOverrides({ [lethalId]: { status: 'refuted' } });
  };

  const handleResetAll = () => {
    setOverrides({});
  };

  if (error) {
    return (
      <div
        data-testid="event-not-found"
        className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4"
      >
        <div className="archival-card rounded-xl p-8 space-y-3">
          <h1 className="font-serif-editorial text-2xl font-bold text-[#991B1B] dark:text-[#FCA5A5]">
            {notFoundEmptyArchive ? '该史实条目不存在' : '未能找到该历史事件档案'}
          </h1>
          <p className="text-sm text-[var(--fw-ink-secondary)]">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              to="/"
              data-testid="back-to-home"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1917] dark:bg-[#F5F0E6] text-[#FAF7F2] dark:text-[#121110] text-xs font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回首页</span>
            </Link>
            <Link
              to="/archive"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--fw-border-strong)] bg-[var(--fw-surface)] text-[var(--fw-ink)] text-xs font-medium hover:bg-[var(--fw-surface-alt)]"
            >
              <span>前往史实档案馆</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!compiled || !impactReport) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="h-8 w-40 rounded bg-[var(--fw-surface-alt)] animate-pulse" />
        <div className="h-44 rounded-xl bg-[var(--fw-surface-alt)] animate-pulse" />
        <div className="h-96 rounded-xl bg-[var(--fw-surface-alt)] animate-pulse" />
      </div>
    );
  }

  const { event } = compiled;
  const hasOverrides = Object.keys(overrides).length > 0;

  const tabs: Array<{
    key: EventTab;
    label: string;
    icon: React.ReactNode;
    badge?: string;
    alert?: boolean;
  }> = [
    {
      key: 'conclusions',
      label: '核心结论与波及',
      icon: <ShieldAlert className="w-4 h-4" />,
      badge: hasOverrides
        ? `${impactReport.metrics.totalAffectedConclusions}/${compiled.layers.conclusionIds.length}`
        : `${compiled.layers.conclusionIds.length}`,
      alert: hasOverrides && impactReport.metrics.totalAffectedConclusions > 0,
    },
    {
      key: 'graph',
      label: '论据依赖图谱',
      icon: <GitMerge className="w-4 h-4" />,
      badge: `${compiled.arguments.length} 边`,
    },
    {
      key: 'timeline',
      label: '全景史实时间轴',
      icon: <History className="w-4 h-4" />,
      badge:
        hasOverrides && impactReport.affectedTimelineIds.length > 0
          ? `受损 ${impactReport.affectedTimelineIds.length}`
          : `${compiled.timeline.length}`,
      alert: hasOverrides && impactReport.affectedTimelineIds.length > 0,
    },
    {
      key: 'perspectives',
      label: '多维史学视角',
      icon: <Scale className="w-4 h-4" />,
      badge: `${compiled.perspectives.length}`,
    },
    {
      key: 'evidence',
      label: '证据与一手史料',
      icon: <FileSearch className="w-4 h-4" />,
      badge: `${compiled.evidence.length}`,
    },
  ];

  return (
    <div className="pb-12">
      {/* Event Monograph Header */}
      <section className="border-b border-[var(--fw-border)] bg-[var(--fw-surface)]/75">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-5">
          {/* Contextual Breadcrumb */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fw-ink-muted)]">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                to={returnContext.to}
                data-testid="event-back-link"
                className="inline-flex items-center gap-1 hover:text-[var(--fw-ink)] transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{returnContext.label}</span>
              </Link>
              <span>/</span>
              <span className="font-mono-tabular text-[var(--fw-ink-secondary)] truncate">
                {event.id}
              </span>
            </div>
            <span className="font-mono-tabular shrink-0">
              档案修订日期：{event.lastUpdated}
            </span>
          </div>

          {/* Era, Category, Date, Region */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-0.5 rounded bg-[var(--fw-surface-alt)] border border-[var(--fw-border-strong)] font-medium text-[var(--fw-ink)]">
              {event.eraLabel ?? ERA_LABELS[event.era]}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded border font-medium ${CATEGORY_META[event.category].bgClass} ${CATEGORY_META[event.category].textClass} ${CATEGORY_META[event.category].borderClass}`}
            >
              {CATEGORY_META[event.category].label}
            </span>
            <Link
              to={`/archive/chronicle/${event.startYear}`}
              className="inline-flex items-center gap-1 font-mono-tabular text-[#991B1B] dark:text-[#FCA5A5] font-medium px-2 hover:underline"
              title="在编年体通鉴中查看起算年份"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{event.dateDisplay}</span>
            </Link>
            <span className="inline-flex items-center gap-1 text-[var(--fw-ink-muted)]">
              <MapPin className="w-3.5 h-3.5" />
              <span>{event.region}</span>
            </span>
          </div>

          {/* Monumental Title & Summary */}
          <div className="space-y-2.5 max-w-4xl">
            <h1 className="font-serif-editorial text-2xl sm:text-3xl lg:text-4xl font-bold text-[var(--fw-ink)] leading-tight">
              {event.title}
            </h1>
            {event.englishTitle && (
              <div className="font-mono-tabular text-xs sm:text-sm text-[var(--fw-ink-muted)] tracking-wide">
                {event.englishTitle}
              </div>
            )}
            <p className="text-base sm:text-lg text-[var(--fw-ink-secondary)] font-serif-editorial">
              {event.subtitle}
            </p>
            <p className="text-sm sm:text-[15px] text-[var(--fw-ink-secondary)] leading-relaxed pt-1">
              {event.summary}
            </p>
          </div>

          {/* Related Figures Strip (links to Biography View) */}
          {sortedFigures.length > 0 && (
            <div
              data-testid="event-figures-bar"
              className="flex flex-wrap items-center gap-2 pt-1 text-xs"
            >
              <span className="inline-flex items-center gap-1 text-[var(--fw-ink-muted)] font-medium mr-0.5">
                <Users className="w-3.5 h-3.5" />
                <span>关联人物：</span>
              </span>
              {sortedFigures.map((fig) => {
                const roleMeta = FIGURE_ROLE_META[fig.role];
                return (
                  <Link
                    key={fig.id}
                    to={`/archive/figures/${fig.id}?year=${event.startYear}`}
                    data-testid={`event-figure-link-${fig.id}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-opacity hover:opacity-85 ${roleMeta.bgClass} ${roleMeta.textClass} ${roleMeta.borderClass}`}
                  >
                    <span className="font-semibold">{fig.name}</span>
                    <span className="text-[10px] opacity-80">
                      · {fig.roleLabel ?? roleMeta.shortLabel}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Core Question & Methodology Callout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            <div className="lg:col-span-7 rounded-xl bg-[var(--fw-paper)] border-l-3 border-[#991B1B] dark:border-[#F87171] border-y border-r border-y-[var(--fw-border)] border-r-[var(--fw-border)] p-4 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#991B1B] dark:text-[#FCA5A5]">
                核心可证伪争点 · Core Question
              </div>
              <p className="font-serif-editorial text-sm sm:text-base font-semibold text-[var(--fw-ink)] leading-relaxed">
                {event.coreQuestion}
              </p>
            </div>
            {event.methodologyNote && (
              <div className="lg:col-span-5 rounded-xl bg-[var(--fw-paper)] border border-[var(--fw-border)] p-4 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#60A5FA]">
                  史料批判方法注记
                </div>
                <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] leading-relaxed">
                  {event.methodologyNote}
                </p>
              </div>
            )}
          </div>

          {/* Tags */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Tag className="w-3.5 h-3.5 text-[var(--fw-ink-muted)] mr-0.5" />
            {event.tags.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 rounded-full bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] border border-[var(--fw-border)]"
              >
                #{t}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Sticky Refutation Sandbox Control Bar */}
      <SandboxBar
        eventId={event.id}
        evidenceMap={evidenceMap}
        overrides={overrides}
        impactReport={impactReport}
        fragility={compiled.fragility}
        onTriggerMostLethal={handleTriggerMostLethal}
        onResetAll={handleResetAll}
        onRemoveOverride={(evId) => handleSetEvidenceStatus(evId, null)}
        onSelectNode={(nid) => setSelectedNodeId(nid)}
      />

      {/* 5-View Synchronized Workspace */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Tabs Navigation */}
        <div
          role="tablist"
          aria-label="史实专论视图切换"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[var(--fw-border)]"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`tab-${tab.key}`}
                onClick={() => handleSelectTab(tab.key)}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                  isActive
                    ? 'border-[#991B1B] dark:border-[#F87171] text-[#991B1B] dark:text-[#FCA5A5] font-semibold'
                    : 'border-transparent text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:border-[var(--fw-border-strong)]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`font-mono-tabular text-[11px] px-1.5 py-0.2 rounded-full ${
                      tab.alert
                        ? 'bg-[#991B1B] text-[#FAF7F2] font-semibold'
                        : isActive
                          ? 'bg-[#FEF2F2] dark:bg-[#991B1B]/28 text-[#991B1B] dark:text-[#FCA5A5]'
                          : 'bg-[var(--fw-surface-alt)] text-[var(--fw-ink-muted)]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active View */}
        <div>
          {activeTab === 'conclusions' && (
            <ConclusionsDashboard
              compiled={compiled}
              overrides={overrides}
              impactReport={impactReport}
              onSelectNode={(nid) => setSelectedNodeId(nid)}
              onSetEvidenceStatus={handleSetEvidenceStatus}
              onJumpToDag={() => handleSelectTab('graph')}
            />
          )}

          {activeTab === 'graph' && (
            <DagGraphView
              compiled={compiled}
              overrides={overrides}
              impactReport={impactReport}
              selectedNodeId={selectedNodeId}
              onSelectNode={(nid) => setSelectedNodeId(nid)}
            />
          )}

          {activeTab === 'timeline' && (
            <ChronologyView
              compiled={compiled}
              overrides={overrides}
              impactReport={impactReport}
              onSelectNode={(nid) => setSelectedNodeId(nid)}
              highlightedEntryId={entryParam}
              locationKey={location.key}
            />
          )}

          {activeTab === 'perspectives' && (
            <PerspectivesView
              compiled={compiled}
              overrides={overrides}
              impactReport={impactReport}
              onSelectNode={(nid) => setSelectedNodeId(nid)}
              onSetEvidenceStatus={handleSetEvidenceStatus}
            />
          )}

          {activeTab === 'evidence' && (
            <EvidenceDossierView
              compiled={compiled}
              overrides={overrides}
              impactReport={impactReport}
              onSelectNode={(nid) => setSelectedNodeId(nid)}
              onSetEvidenceStatus={handleSetEvidenceStatus}
            />
          )}
        </div>
      </div>

      {/* Node Inspector Drawer */}
      <NodeInspectorDrawer
        compiled={compiled}
        selectedNodeId={selectedNodeId}
        overrides={overrides}
        impactReport={impactReport}
        onClose={handleCloseDrawer}
        onSelectNode={(nid) => setSelectedNodeId(nid)}
        onSetEvidenceStatus={handleSetEvidenceStatus}
      />
    </div>
  );
}
