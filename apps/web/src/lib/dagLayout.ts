import type { ArgumentEdge, ClaimNode, EvidenceItem } from '@factwiki/schema';

export type DagNodeKind = 'evidence' | 'sub_claim' | 'conclusion';

export interface DagLayoutNode {
  id: string;
  kind: DagNodeKind;
  title: string;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DagLayoutEdge {
  edge: ArgumentEdge;
  from: DagLayoutNode;
  to: DagLayoutNode;
  pathD: string;
  labelX: number;
  labelY: number;
}

export interface DagColumnHeader {
  column: number;
  title: string;
  subtitle: string;
  x: number;
  width: number;
  count: number;
}

export interface DagLayout {
  nodes: DagLayoutNode[];
  nodeMap: Map<string, DagLayoutNode>;
  edges: DagLayoutEdge[];
  columns: DagColumnHeader[];
  width: number;
  height: number;
}

const NODE_WIDTH = 264;
const NODE_HEIGHT = 82;
const COL_GAP = 104;
const ROW_GAP = 10;
const PAD_X = 32;
const PAD_TOP = 66;
const PAD_BOTTOM = 32;

export function computeDagLayout(
  evidence: EvidenceItem[],
  claims: ClaimNode[],
  edges: ArgumentEdge[],
): DagLayout {
  const evidenceSet = new Set(evidence.map((e) => e.id));
  const subClaims = claims.filter((c) => c.layer === 'sub_claim');
  const conclusions = claims.filter((c) => c.layer === 'conclusion');

  // Compute topological depth for sub_claims so sub_claim -> sub_claim flows strictly left-to-right
  const subClaimDepth = new Map<string, number>();
  for (const sc of subClaims) {
    subClaimDepth.set(sc.id, 1);
  }

  let changed = true;
  let guard = 0;
  while (changed && guard < subClaims.length + 2) {
    changed = false;
    guard += 1;
    for (const edge of edges) {
      if (subClaimDepth.has(edge.fromId) && subClaimDepth.has(edge.toId)) {
        const fromD = subClaimDepth.get(edge.fromId) ?? 1;
        const toD = subClaimDepth.get(edge.toId) ?? 1;
        if (toD <= fromD) {
          subClaimDepth.set(edge.toId, fromD + 1);
          changed = true;
        }
      }
    }
  }

  let maxSubDepth = 0;
  for (const d of subClaimDepth.values()) {
    if (d > maxSubDepth) maxSubDepth = d;
  }

  const conclusionColumn = maxSubDepth + 1;
  const totalColumns = conclusionColumn + 1;

  // Assign nodes to columns
  const columnBuckets: Array<Array<{ id: string; kind: DagNodeKind; title: string }>> =
    Array.from({ length: totalColumns }, () => []);

  for (const ev of evidence) {
    columnBuckets[0]?.push({ id: ev.id, kind: 'evidence', title: ev.title });
  }
  for (const sc of subClaims) {
    const col = subClaimDepth.get(sc.id) ?? 1;
    columnBuckets[col]?.push({ id: sc.id, kind: 'sub_claim', title: sc.title });
  }
  for (const cl of conclusions) {
    columnBuckets[conclusionColumn]?.push({
      id: cl.id,
      kind: 'conclusion',
      title: cl.title,
    });
  }

  // Adjacency maps for barycenter crossing reduction
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    const outList = outgoing.get(edge.fromId) ?? [];
    outList.push(edge.toId);
    outgoing.set(edge.fromId, outList);

    const inList = incoming.get(edge.toId) ?? [];
    inList.push(edge.fromId);
    incoming.set(edge.toId, inList);
  }

  // Initialize normalized rank [0..1] in each column
  const rankMap = new Map<string, number>();
  const updateRanks = () => {
    for (const bucket of columnBuckets) {
      const denom = Math.max(1, bucket.length - 1);
      bucket.forEach((item, idx) => {
        rankMap.set(item.id, bucket.length === 1 ? 0.5 : idx / denom);
      });
    }
  };
  updateRanks();

  // 3 forward + backward barycenter sweeps for clean visual routing
  for (let iter = 0; iter < 3; iter++) {
    // Forward sweep (left -> right)
    for (let col = 1; col < totalColumns; col++) {
      const bucket = columnBuckets[col];
      if (!bucket || bucket.length <= 1) continue;
      const scored = bucket.map((item, origIdx) => {
        const preds = incoming.get(item.id) ?? [];
        const predRanks = preds
          .map((p) => rankMap.get(p))
          .filter((v): v is number => v !== undefined);
        const avg =
          predRanks.length > 0
            ? predRanks.reduce((a, b) => a + b, 0) / predRanks.length
            : origIdx / Math.max(1, bucket.length - 1);
        return { item, score: avg, origIdx };
      });
      scored.sort((a, b) => a.score - b.score || a.origIdx - b.origIdx);
      columnBuckets[col] = scored.map((s) => s.item);
      updateRanks();
    }

    // Backward sweep (right -> left)
    for (let col = totalColumns - 2; col >= 0; col--) {
      const bucket = columnBuckets[col];
      if (!bucket || bucket.length <= 1) continue;
      const scored = bucket.map((item, origIdx) => {
        const succs = outgoing.get(item.id) ?? [];
        const succRanks = succs
          .map((s) => rankMap.get(s))
          .filter((v): v is number => v !== undefined);
        const avg =
          succRanks.length > 0
            ? succRanks.reduce((a, b) => a + b, 0) / succRanks.length
            : origIdx / Math.max(1, bucket.length - 1);
        return { item, score: avg, origIdx };
      });
      scored.sort((a, b) => a.score - b.score || a.origIdx - b.origIdx);
      columnBuckets[col] = scored.map((s) => s.item);
      updateRanks();
    }
  }

  // Compute max column height to vertically center shorter columns
  const maxRows = Math.max(1, ...columnBuckets.map((b) => b.length));
  const contentHeight = maxRows * NODE_HEIGHT + Math.max(0, maxRows - 1) * ROW_GAP;
  const totalHeight = PAD_TOP + contentHeight + PAD_BOTTOM;
  const totalWidth =
    PAD_X * 2 + totalColumns * NODE_WIDTH + Math.max(0, totalColumns - 1) * COL_GAP;

  const nodes: DagLayoutNode[] = [];
  const nodeMap = new Map<string, DagLayoutNode>();
  const columns: DagColumnHeader[] = [];

  columnBuckets.forEach((bucket, col) => {
    const colX = PAD_X + col * (NODE_WIDTH + COL_GAP);
    const colContentHeight =
      bucket.length * NODE_HEIGHT + Math.max(0, bucket.length - 1) * ROW_GAP;
    const startY = PAD_TOP + (contentHeight - colContentHeight) / 2;

    const headerTitle =
      col === 0
        ? '原子论据层'
        : col === conclusionColumn
          ? '核心史学结论层'
          : maxSubDepth === 1
            ? '中间推论层'
            : `中间推论 · 第 ${col} 阶`;

    const headerSubtitle =
      col === 0
        ? 'Evidence · 可证伪起点'
        : col === conclusionColumn
          ? 'Conclusions · 动态计算'
          : 'Sub-Claims · 传导节点';

    columns.push({
      column: col,
      title: headerTitle,
      subtitle: headerSubtitle,
      x: colX,
      width: NODE_WIDTH,
      count: bucket.length,
    });

    bucket.forEach((item, rowIdx) => {
      const node: DagLayoutNode = {
        id: item.id,
        kind: item.kind,
        title: item.title,
        column: col,
        x: colX,
        y: startY + rowIdx * (NODE_HEIGHT + ROW_GAP),
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      };
      nodes.push(node);
      nodeMap.set(node.id, node);
    });
  });

  // Compute graceful Bezier paths with small vertical fan-out at ports
  const outEdgeIndices = new Map<string, ArgumentEdge[]>();
  const inEdgeIndices = new Map<string, ArgumentEdge[]>();
  for (const edge of edges) {
    const outs = outEdgeIndices.get(edge.fromId) ?? [];
    outs.push(edge);
    outEdgeIndices.set(edge.fromId, outs);

    const ins = inEdgeIndices.get(edge.toId) ?? [];
    ins.push(edge);
    inEdgeIndices.set(edge.toId, ins);
  }

  // Sort port attachments by opposite node's y to keep curves untangled
  for (const [, list] of outEdgeIndices) {
    list.sort((a, b) => (nodeMap.get(a.toId)?.y ?? 0) - (nodeMap.get(b.toId)?.y ?? 0));
  }
  for (const [, list] of inEdgeIndices) {
    list.sort((a, b) => (nodeMap.get(a.fromId)?.y ?? 0) - (nodeMap.get(b.fromId)?.y ?? 0));
  }

  const layoutEdges: DagLayoutEdge[] = [];
  for (const edge of edges) {
    const from = nodeMap.get(edge.fromId);
    const to = nodeMap.get(edge.toId);
    if (!from || !to) continue;

    const outs = outEdgeIndices.get(edge.fromId) ?? [edge];
    const ins = inEdgeIndices.get(edge.toId) ?? [edge];
    const outIdx = Math.max(0, outs.findIndex((e) => e.id === edge.id));
    const inIdx = Math.max(0, ins.findIndex((e) => e.id === edge.id));

    const outSpread = Math.min(36, Math.max(0, (outs.length - 1) * 9));
    const inSpread = Math.min(36, Math.max(0, (ins.length - 1) * 9));

    const outOffset =
      outs.length <= 1 ? 0 : -outSpread / 2 + (outIdx / (outs.length - 1)) * outSpread;
    const inOffset =
      ins.length <= 1 ? 0 : -inSpread / 2 + (inIdx / (ins.length - 1)) * inSpread;

    const x1 = from.x + from.width;
    const y1 = from.y + from.height / 2 + outOffset;
    const x2 = to.x;
    const y2 = to.y + to.height / 2 + inOffset;

    const dx = Math.max(48, (x2 - x1) * 0.48);
    // If edge skips a column (e.g. Evidence -> Conclusion directly), gently arch slightly
    const colSpan = to.column - from.column;
    const archOffset =
      colSpan > 1 && evidenceSet.has(edge.fromId)
        ? (y1 < totalHeight / 2 ? -18 : 18)
        : 0;

    const cx1 = x1 + dx;
    const cy1 = y1 + archOffset;
    const cx2 = x2 - dx;
    const cy2 = y2 + archOffset;

    const pathD = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    // Midpoint at t = 0.5 on cubic Bezier
    const labelX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
    const labelY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;

    layoutEdges.push({
      edge,
      from,
      to,
      pathD,
      labelX,
      labelY,
    });
  }

  return {
    nodes,
    nodeMap,
    edges: layoutEdges,
    columns,
    width: totalWidth,
    height: totalHeight,
  };
}
