import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Filter,
  Maximize2,
  MousePointerClick,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ArgumentEdge,
  CompiledEvent,
  ImpactReport,
  OverrideMap,
} from '@factwiki/schema';
import { computeDagLayout } from '../lib/dagLayout';
import {
  CLAIM_STATUS_META,
  EVIDENCE_STATUS_META,
  RELATION_META,
  formatPct,
  formatSignedDelta,
} from '../lib/labels';
import { useTheme } from '../lib/theme';

interface DagGraphViewProps {
  compiled: CompiledEvent;
  overrides: OverrideMap;
  impactReport: ImpactReport;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

function wrapTitle(text: string, maxCharsPerLine = 16): [string, string | null] {
  if (text.length <= maxCharsPerLine) return [text, null];
  const line1 = text.slice(0, maxCharsPerLine);
  const rest = text.slice(maxCharsPerLine);
  const line2 =
    rest.length > maxCharsPerLine
      ? `${rest.slice(0, maxCharsPerLine - 1)}…`
      : rest;
  return [line1, line2];
}

export function DagGraphView({
  compiled,
  overrides,
  impactReport,
  selectedNodeId,
  onSelectNode,
}: DagGraphViewProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.88);
  const [pan, setPan] = useState({ x: 16, y: 12 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [hoveredEdge, setHoveredEdge] = useState<ArgumentEdge | null>(null);
  const [onlyAffected, setOnlyAffected] = useState(false);

  const layout = useMemo(
    () =>
      computeDagLayout(compiled.evidence, compiled.claims, compiled.arguments),
    [compiled.evidence, compiled.claims, compiled.arguments],
  );

  // Fit-to-screen whenever event changes
  const fitToScreen = () => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const availW = Math.max(320, rect.width - 28);
    const availH = Math.max(460, rect.height - 24);
    const fitScale = Math.min(1.08, availW / layout.width, availH / layout.height);
    const clampedScale = Math.max(0.42, Math.min(1.12, fitScale));
    const offsetX = Math.max(12, (rect.width - layout.width * clampedScale) / 2);
    const offsetY = Math.max(8, (rect.height - layout.height * clampedScale) / 2);
    setScale(clampedScale);
    setPan({ x: offsetX, y: offsetY });
  };

  useEffect(() => {
    fitToScreen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled.event.id, layout.width, layout.height]);

  const hasOverrides = Object.keys(overrides).length > 0;

  // Compute shockwave nodes & edges from live ImpactReport
  const { shockwaveNodes, shockwaveEdges, reinstatementEdges, traceMap } =
    useMemo(() => {
      const nodes = new Set<string>(Object.keys(overrides));
      const edges = new Set<string>();
      const positiveEdges = new Set<string>();
      const tMap = new Map(impactReport.affectedClaims.map((t) => [t.claimId, t]));

      for (const trace of impactReport.affectedClaims) {
        nodes.add(trace.claimId);
        for (const p of trace.propagationPaths) {
          for (const nid of p.nodeIds) nodes.add(nid);
          for (const aid of p.argumentIds) {
            edges.add(aid);
            if (p.netPolarity === 'positive') {
              positiveEdges.add(aid);
            }
          }
        }
      }

      return {
        shockwaveNodes: nodes,
        shockwaveEdges: edges,
        reinstatementEdges: positiveEdges,
        traceMap: tMap,
      };
    }, [overrides, impactReport]);

  // Reset onlyAffected filter when sandbox resets
  useEffect(() => {
    if (!hasOverrides && onlyAffected) {
      setOnlyAffected(false);
    }
  }, [hasOverrides, onlyAffected]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Only pan when clicking background SVG, not a node
    if ((e.target as Element).closest('[data-dag-node="true"]')) return;
    setIsPanning(true);
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isPanning) return;
    setPan({
      x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
      y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setIsPanning(false);
  };

  const handleZoom = (factor: number) => {
    setScale((prev) => Math.max(0.35, Math.min(2.0, +(prev * factor).toFixed(2))));
  };

  const surfaceFill = isDark ? '#1B1917' : '#FFFDF9';
  const surfaceRefutedFill = isDark ? '#2D1616' : '#FEF2F2';
  const inkPrimary = isDark ? '#F5F0E6' : '#1C1917';
  const inkMuted = isDark ? '#9E9486' : '#78716C';
  const borderDefault = isDark ? '#3A352F' : '#D8CFC0';

  const nodeTitleMap = useMemo(
    () =>
      new Map<string, string>([
        ...compiled.evidence.map((e) => [e.id, e.title] as const),
        ...compiled.claims.map((c) => [c.id, c.title] as const),
      ]),
    [compiled.evidence, compiled.claims],
  );

  return (
    <div className="space-y-4" data-testid="dag-graph-view">
      {/* Header & Controls Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-editorial text-xl font-bold text-[var(--fw-ink)]">
            交互式「论据 → 推论 → 结论」依赖图谱（DAG）
          </h2>
          <p className="text-xs sm:text-sm text-[var(--fw-ink-secondary)] mt-0.5 flex items-center gap-1.5">
            <MousePointerClick className="w-3.5 h-3.5 shrink-0 text-[#991B1B] dark:text-[#F87171]" />
            <span>
              点击任意节点打开检视器，直接切换「假设推翻 / 存疑 / 恢复」，实时观察因果冲击波沿依赖链传导。
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {hasOverrides && (
            <button
              type="button"
              onClick={() => setOnlyAffected((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                onlyAffected
                  ? 'bg-[#991B1B] text-[#FAF7F2] border-[#991B1B]'
                  : 'bg-[var(--fw-surface)] text-[var(--fw-ink)] border-[var(--fw-border-strong)] hover:bg-[var(--fw-surface-alt)]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>仅突出受波及链路</span>
            </button>
          )}
          <div className="inline-flex items-center rounded-md border border-[var(--fw-border)] bg-[var(--fw-surface)] overflow-hidden">
            <button
              type="button"
              onClick={() => handleZoom(0.85)}
              aria-label="缩小图谱"
              className="px-2.5 py-1.5 hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono-tabular text-[var(--fw-ink-muted)] border-x border-[var(--fw-border)]">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleZoom(1.18)}
              aria-label="放大图谱"
              className="px-2.5 py-1.5 hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={fitToScreen}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[var(--fw-border)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>适配画布</span>
          </button>
        </div>
      </div>

      {/* Edge Semantics Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 rounded-lg archival-card text-xs">
        <span className="font-medium text-[var(--fw-ink-muted)]">连线语义：</span>
        {(
          ['requires', 'supports', 'contradicts', 'qualifies'] as const
        ).map((rel) => {
          const meta = RELATION_META[rel];
          return (
            <span key={rel} className="inline-flex items-center gap-2">
              <svg width="28" height="10" aria-hidden="true">
                <line
                  x1="1"
                  y1="5"
                  x2="27"
                  y2="5"
                  stroke={isDark ? meta.strokeDark : meta.strokeLight}
                  strokeWidth={meta.strokeWidth}
                  strokeDasharray={meta.strokeDasharray}
                />
              </svg>
              <span className="text-[var(--fw-ink)] font-medium">{meta.label}</span>
              <span className="font-mono-tabular text-[11px] text-[var(--fw-ink-muted)]">
                ({meta.english})
              </span>
            </span>
          );
        })}
        <span className="inline-flex items-center gap-1.5 text-[var(--fw-ink-muted)] ml-auto">
          <Eye className="w-3.5 h-3.5" />
          <span>拖拽空白处平移画布</span>
        </span>
      </div>

      {/* Main Interactive SVG Canvas */}
      <div
        ref={containerRef}
        className="relative rounded-xl border border-[var(--fw-border-strong)] bg-[var(--fw-paper)] archival-paper-grid overflow-hidden select-none"
        style={{ height: 'min(80vh, 780px)', minHeight: '520px' }}
      >
        <svg
          data-testid="dag-svg"
          width="100%"
          height="100%"
          className={isPanning ? 'cursor-grabbing' : 'cursor-grab'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          <defs>
            <marker
              id="arrow-requires"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path
                d="M 0 1.5 L 8.5 5 L 0 8.5 z"
                fill={isDark ? '#F59E0B' : '#B45309'}
              />
            </marker>
            <marker
              id="arrow-supports"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path
                d="M 0 1.5 L 8.5 5 L 0 8.5 z"
                fill={isDark ? '#4ADE80' : '#2E6B47'}
              />
            </marker>
            <marker
              id="arrow-contradicts"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path
                d="M 0 1.5 L 8.5 5 L 0 8.5 z"
                fill={isDark ? '#F87171' : '#991B1B'}
              />
            </marker>
            <marker
              id="arrow-qualifies"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path
                d="M 0 1.5 L 8.5 5 L 0 8.5 z"
                fill={isDark ? '#60A5FA' : '#1D4ED8'}
              />
            </marker>
            <marker
              id="arrow-shock-red"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path
                d="M 0 1 L 9 5 L 0 9 z"
                fill={isDark ? '#F87171' : '#991B1B'}
              />
            </marker>
            <marker
              id="arrow-shock-jade"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path
                d="M 0 1 L 9 5 L 0 9 z"
                fill={isDark ? '#4ADE80' : '#1E5631'}
              />
            </marker>
          </defs>

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${scale})`}>
            {/* Column Headers & Subtle Dividers */}
            {layout.columns.map((col, idx) => (
              <g key={col.column}>
                {idx > 0 && (
                  <line
                    x1={col.x - 64}
                    y1={16}
                    x2={col.x - 64}
                    y2={layout.height - 16}
                    stroke={borderDefault}
                    strokeWidth={1}
                    strokeDasharray="4 6"
                    opacity={0.55}
                  />
                )}
                <rect
                  x={col.x}
                  y={16}
                  width={col.width}
                  height={40}
                  rx={6}
                  fill={isDark ? '#24211E' : '#F3EDE2'}
                  stroke={borderDefault}
                  strokeWidth={1}
                />
                <text
                  x={col.x + 12}
                  y={33}
                  fontSize="12"
                  fontWeight="700"
                  fill={inkPrimary}
                  className="font-serif-editorial"
                >
                  {col.title} ({col.count})
                </text>
                <text
                  x={col.x + 12}
                  y={48}
                  fontSize="10"
                  fill={inkMuted}
                  className="font-mono-tabular"
                >
                  {col.subtitle}
                </text>
              </g>
            ))}

            {/* Directed Argument Edges */}
            {layout.edges.map(({ edge, pathD }) => {
              const relMeta = RELATION_META[edge.relation];
              const isShock = hasOverrides && shockwaveEdges.has(edge.id);
              const isPositiveShock = isShock && reinstatementEdges.has(edge.id);
              const isRelatedToSelected =
                selectedNodeId !== null &&
                (edge.fromId === selectedNodeId || edge.toId === selectedNodeId);
              const isHovered = hoveredEdge?.id === edge.id;

              const dimEdge =
                (hasOverrides && onlyAffected && !isShock) ||
                (hasOverrides && !isShock && !isRelatedToSelected && !isHovered) ||
                (selectedNodeId !== null &&
                  !hasOverrides &&
                  !isRelatedToSelected &&
                  !isHovered);

              const strokeColor = isShock
                ? isPositiveShock
                  ? isDark
                    ? '#4ADE80'
                    : '#1E5631'
                  : isDark
                    ? '#F87171'
                    : '#991B1B'
                : isDark
                  ? relMeta.strokeDark
                  : relMeta.strokeLight;

              const markerId = isShock
                ? isPositiveShock
                  ? 'url(#arrow-shock-jade)'
                  : 'url(#arrow-shock-red)'
                : `url(#arrow-${edge.relation})`;

              return (
                <g
                  key={edge.id}
                  opacity={dimEdge ? 0.16 : isShock || isHovered || isRelatedToSelected ? 1 : 0.72}
                  onMouseEnter={() => setHoveredEdge(edge)}
                  onMouseLeave={() => setHoveredEdge(null)}
                  className="transition-opacity duration-200"
                >
                  {/* Wide invisible hit target for easy hovering */}
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />

                  {/* Shockwave glow backdrop */}
                  {isShock && (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={6}
                      opacity={0.22}
                    />
                  )}

                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={
                      isShock || isHovered || isRelatedToSelected
                        ? Math.max(2.6, relMeta.strokeWidth + 0.6)
                        : relMeta.strokeWidth
                    }
                    strokeDasharray={isShock ? undefined : relMeta.strokeDasharray}
                    markerEnd={markerId}
                    className={isShock ? 'dag-edge-shockwave' : undefined}
                  />
                </g>
              );
            })}

            {/* DAG Nodes */}
            {layout.nodes.map((node) => {
              const isEvidence = node.kind === 'evidence';
              const evalEv = isEvidence
                ? impactReport.simulated.evidence[node.id]
                : undefined;
              const evalCl = !isEvidence
                ? impactReport.simulated.claims[node.id]
                : undefined;
              const trace = !isEvidence ? traceMap.get(node.id) : undefined;
              const blast = isEvidence
                ? compiled.fragility.byEvidence[node.id]
                : undefined;

              const isSelected = selectedNodeId === node.id;
              const isOverridden = Boolean(overrides[node.id]);
              const isShockNode = hasOverrides && shockwaveNodes.has(node.id);

              const accentColor = isEvidence
                ? evalEv?.effectiveStatus === 'refuted'
                  ? '#991B1B'
                  : evalEv?.effectiveStatus === 'contested' ||
                      evalEv?.effectiveStatus === 'weakened'
                    ? '#B45309'
                    : evalEv?.effectiveStatus === 'probable'
                      ? '#1D4ED8'
                      : '#1E5631'
                : evalCl
                  ? CLAIM_STATUS_META[evalCl.status].barColor
                  : '#57534E';

              const statusLabel = isEvidence
                ? EVIDENCE_STATUS_META[evalEv?.effectiveStatus ?? 'verified'].label
                : evalCl
                  ? CLAIM_STATUS_META[evalCl.status].label
                  : '';

              const confidencePct = isEvidence
                ? evalEv?.effectiveConfidence ?? 0
                : evalCl?.effectiveConfidence ?? 0;

              const isBrokenCard =
                (isEvidence && evalEv?.effectiveStatus === 'refuted') ||
                (!isEvidence && evalCl?.status === 'collapsed');

              const [line1, line2] = wrapTitle(node.title, 16);

              return (
                <g
                  key={node.id}
                  data-dag-node="true"
                  data-testid={`dag-node-${node.id}`}
                  transform={`translate(${node.x}, ${node.y})`}
                  opacity={
                    hasOverrides
                      ? isShockNode || isSelected
                        ? 1
                        : onlyAffected
                          ? 0.2
                          : 0.45
                      : 1
                  }
                  onClick={() => onSelectNode(node.id)}
                  className="cursor-pointer transition-opacity duration-200"
                >
                  {/* Shockwave / selection outer ring */}
                  {(isSelected || isOverridden || (isShockNode && trace)) && (
                    <rect
                      x={-3.5}
                      y={-3.5}
                      width={node.width + 7}
                      height={node.height + 7}
                      rx={10}
                      fill="none"
                      stroke={
                        trace?.isReinstatement
                          ? isDark
                            ? '#4ADE80'
                            : '#1E5631'
                          : isDark
                            ? '#F87171'
                            : '#991B1B'
                      }
                      strokeWidth={isSelected ? 2.5 : 2}
                      className={isShockNode ? 'dag-node-pulse' : undefined}
                    />
                  )}

                  {/* Card Base */}
                  <rect
                    x={0}
                    y={0}
                    width={node.width}
                    height={node.height}
                    rx={8}
                    fill={isBrokenCard ? surfaceRefutedFill : surfaceFill}
                    stroke={
                      isBrokenCard
                        ? isDark
                          ? '#F87171'
                          : '#991B1B'
                        : isSelected
                          ? accentColor
                          : borderDefault
                    }
                    strokeWidth={isBrokenCard || isSelected ? 1.6 : 1}
                  />

                  {/* Left Epistemic Accent Bar */}
                  <rect
                    x={0}
                    y={0}
                    width={6}
                    height={node.height}
                    rx={3}
                    fill={accentColor}
                  />

                  {/* Top Row: Status Label + Keystone/Sandbox Tag + Confidence % */}
                  <text
                    x={14}
                    y={17}
                    fontSize="11"
                    fontWeight="600"
                    fill={accentColor}
                  >
                    {statusLabel}
                    {isOverridden ? ' · 假设' : ''}
                    {isEvidence && blast?.isKeystone ? ' · 承重' : ''}
                  </text>

                  <text
                    x={node.width - 10}
                    y={17}
                    textAnchor="end"
                    fontSize="11.5"
                    fontWeight="700"
                    fill={accentColor}
                    className="font-mono-tabular"
                  >
                    {formatPct(confidencePct)}
                  </text>

                  {/* Title Lines (reserved above bottom delta-pill lane y=60..78) */}
                  <text
                    x={14}
                    y={line2 ? 35 : 43}
                    fontSize="13"
                    fontWeight={node.kind === 'conclusion' ? '700' : '600'}
                    fill={inkPrimary}
                    textDecoration={
                      isEvidence && evalEv?.effectiveStatus === 'refuted'
                        ? 'line-through'
                        : undefined
                    }
                    className={
                      node.kind === 'conclusion' ? 'font-serif-editorial' : undefined
                    }
                  >
                    {line1}
                  </text>
                  {line2 && (
                    <text
                      x={14}
                      y={51}
                      fontSize="12.5"
                      fontWeight={node.kind === 'conclusion' ? '700' : '500'}
                      fill={inkPrimary}
                      textDecoration={
                        isEvidence && evalEv?.effectiveStatus === 'refuted'
                          ? 'line-through'
                          : undefined
                      }
                    >
                      {line2}
                    </text>
                  )}

                  {/* Dedicated Bottom Row: Live Delta pill when affected (zero overlap with line2) */}
                  {trace && (
                    <g
                      data-testid={`dag-delta-pill-${node.id}`}
                      transform={`translate(${node.width - 70}, ${node.height - 21})`}
                    >
                      <rect
                        width={62}
                        height={16}
                        rx={4}
                        fill={
                          trace.confidenceDelta > 0
                            ? '#1E5631'
                            : '#991B1B'
                        }
                      />
                      <text
                        x={31}
                        y={11.5}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight="700"
                        fill="#FAF7F2"
                        className="font-mono-tabular"
                      >
                        {formatSignedDelta(trace.confidenceDelta)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Bottom Floating Warrant Tooltip when hovering an edge */}
        {hoveredEdge && (
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-xl rounded-lg bg-[var(--fw-surface)]/96 border border-[var(--fw-border-strong)] shadow-lg px-3.5 py-2.5 text-xs pointer-events-none space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 font-medium text-[var(--fw-ink)]">
              <span className="truncate max-w-[180px]">
                {nodeTitleMap.get(hoveredEdge.fromId) ?? hoveredEdge.fromId}
              </span>
              <span className="font-mono-tabular px-1.5 py-0.2 rounded bg-[var(--fw-surface-alt)] text-[10px]">
                --{RELATION_META[hoveredEdge.relation].label} ({hoveredEdge.weight.toFixed(2)})→
              </span>
              <span className="truncate max-w-[180px]">
                {nodeTitleMap.get(hoveredEdge.toId) ?? hoveredEdge.toId}
              </span>
            </div>
            <p className="text-[var(--fw-ink-secondary)] leading-relaxed">
              {hoveredEdge.warrant}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
