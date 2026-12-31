import type {
  ArgumentEdge,
  ArgumentRelation,
  EventData,
  PropagationPath,
} from '@factwiki/schema';
import { compareIds } from './math.js';

export type NodeLayerKind = 'evidence' | 'sub_claim' | 'conclusion';

export interface GraphIndex {
  nodeLayers: Map<string, NodeLayerKind>;
  outgoing: Map<string, ArgumentEdge[]>;
  incoming: Map<string, ArgumentEdge[]>;
}

const LAYER_RANK: Record<NodeLayerKind, number> = {
  evidence: 0,
  sub_claim: 1,
  conclusion: 2,
};

/**
 * Build deterministic outgoing/incoming adjacency indices for all evidence & claim nodes.
 */
export function buildGraphIndex(event: EventData): GraphIndex {
  const nodeLayers = new Map<string, NodeLayerKind>();
  const outgoing = new Map<string, ArgumentEdge[]>();
  const incoming = new Map<string, ArgumentEdge[]>();

  for (const ev of event.evidence) {
    nodeLayers.set(ev.id, 'evidence');
    outgoing.set(ev.id, []);
    incoming.set(ev.id, []);
  }
  for (const claim of event.claims) {
    nodeLayers.set(claim.id, claim.layer);
    outgoing.set(claim.id, []);
    incoming.set(claim.id, []);
  }

  // Sort arguments deterministically by id before indexing so traversal is order-stable.
  const sortedArgs = [...event.arguments].sort((a, b) =>
    compareIds(a.id, b.id),
  );
  for (const arg of sortedArgs) {
    if (nodeLayers.has(arg.fromId) && nodeLayers.has(arg.toId)) {
      outgoing.get(arg.fromId)?.push(arg);
      incoming.get(arg.toId)?.push(arg);
    }
  }

  return { nodeLayers, outgoing, incoming };
}

/**
 * Compare two node IDs by layer (evidence < sub_claim < conclusion), then lexicographically.
 */
function compareNodesByLayerAndId(
  a: string,
  b: string,
  nodeLayers: Map<string, NodeLayerKind>,
): number {
  const layerA = nodeLayers.get(a);
  const layerB = nodeLayers.get(b);
  const rankA = layerA ? LAYER_RANK[layerA] : 99;
  const rankB = layerB ? LAYER_RANK[layerB] : 99;
  if (rankA !== rankB) return rankA - rankB;
  return compareIds(a, b);
}

/**
 * Deterministically sort an event's graph in topological order using Kahn's algorithm
 * with (layerRank, id) tie-breaking: Evidence -> sub_claim -> conclusion.
 *
 * If any directed cycle exists, returns `{ order: partialOrder, cycle: [v1, ..., v1] }`.
 */
export function topologicalSortEvent(event: EventData): {
  order: string[];
  cycle: string[] | null;
} {
  const { nodeLayers, outgoing } = buildGraphIndex(event);
  const allNodeIds = [...nodeLayers.keys()].sort((a, b) =>
    compareNodesByLayerAndId(a, b, nodeLayers),
  );

  const inDegree = new Map<string, number>();
  for (const id of allNodeIds) {
    inDegree.set(id, 0);
  }
  for (const [fromId, edges] of outgoing.entries()) {
    if (!inDegree.has(fromId)) continue;
    for (const edge of edges) {
      if (inDegree.has(edge.toId)) {
        inDegree.set(edge.toId, (inDegree.get(edge.toId) ?? 0) + 1);
      }
    }
  }

  const ready: string[] = [];
  for (const id of allNodeIds) {
    if ((inDegree.get(id) ?? 0) === 0) {
      ready.push(id);
    }
  }

  const order: string[] = [];
  const visited = new Set<string>();

  while (ready.length > 0) {
    ready.sort((a, b) => compareNodesByLayerAndId(a, b, nodeLayers));
    const current = ready.shift();
    if (current === undefined) break;

    order.push(current);
    visited.add(current);

    const edges = outgoing.get(current) ?? [];
    for (const edge of edges) {
      const nextDeg = (inDegree.get(edge.toId) ?? 0) - 1;
      inDegree.set(edge.toId, nextDeg);
      if (nextDeg === 0) {
        ready.push(edge.toId);
      }
    }
  }

  if (order.length === allNodeIds.length) {
    return { order, cycle: null };
  }

  // Extract a deterministic cycle path among unvisited nodes via 3-color DFS.
  const remainingIds = allNodeIds
    .filter((id) => !visited.has(id))
    .sort(compareIds);
  const remainingSet = new Set(remainingIds);
  const color = new Map<string, 0 | 1 | 2>();
  for (const id of remainingIds) {
    color.set(id, 0);
  }

  const stack: string[] = [];
  let foundCycle: string[] | null = null;

  const dfs = (u: string): boolean => {
    color.set(u, 1);
    stack.push(u);

    const edges = [...(outgoing.get(u) ?? [])].sort((a, b) =>
      compareIds(a.toId, b.toId) || compareIds(a.id, b.id),
    );
    for (const edge of edges) {
      const v = edge.toId;
      if (!remainingSet.has(v)) continue;
      const vColor = color.get(v) ?? 0;
      if (vColor === 1) {
        const startIdx = stack.indexOf(v);
        foundCycle = [...stack.slice(startIdx), v];
        return true;
      }
      if (vColor === 0) {
        if (dfs(v)) return true;
      }
    }

    stack.pop();
    color.set(u, 2);
    return false;
  };

  for (const startId of remainingIds) {
    if ((color.get(startId) ?? 0) === 0) {
      if (dfs(startId)) break;
    }
  }

  return { order, cycle: foundCycle };
}

/**
 * Compute propagation path polarity according to docs/architecture.md §3.5:
 * - Odd number of `contradicts` edges => 'positive' (refuting source lifts/reinstates target)
 * - Zero `contradicts` edges and at least one `qualifies` edge => 'qualifying'
 * - Even number of `contradicts` edges otherwise => 'negative' (refuting source hurts target)
 */
export function computePathPolarity(
  relations: ArgumentRelation[],
): 'negative' | 'positive' | 'qualifying' {
  let contradictsCount = 0;
  let hasQualifies = false;

  for (const rel of relations) {
    if (rel === 'contradicts') contradictsCount += 1;
    if (rel === 'qualifies') hasQualifies = true;
  }

  if (contradictsCount % 2 === 1) {
    return 'positive';
  }
  if (hasQualifies) {
    return 'qualifying';
  }
  return 'negative';
}

/**
 * Find all claim node IDs reachable from `startNodeId` via directed edges.
 */
export function findReachableClaims(
  index: GraphIndex,
  startNodeId: string,
  allowedRelations?: ReadonlySet<ArgumentRelation>,
): string[] {
  const visited = new Set<string>([startNodeId]);
  const queue: string[] = [startNodeId];
  const reachableClaims: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;

    const edges = index.outgoing.get(current) ?? [];
    for (const edge of edges) {
      if (allowedRelations && !allowedRelations.has(edge.relation)) continue;
      if (!visited.has(edge.toId)) {
        visited.add(edge.toId);
        queue.push(edge.toId);
        const layer = index.nodeLayers.get(edge.toId);
        if (layer === 'sub_claim' || layer === 'conclusion') {
          reachableClaims.push(edge.toId);
        }
      }
    }
  }

  reachableClaims.sort(compareIds);
  return reachableClaims;
}

/**
 * Find the shortest directed node path from `sourceId` to `targetId` (or null if unreachable).
 */
export function findShortestNodePath(
  index: GraphIndex,
  sourceId: string,
  targetId: string,
): string[] | null {
  if (sourceId === targetId) return [sourceId];
  const visited = new Set<string>([sourceId]);
  const parent = new Map<string, string>();
  const queue: string[] = [sourceId];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;

    const edges = index.outgoing.get(current) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.toId)) continue;
      visited.add(edge.toId);
      parent.set(edge.toId, current);
      if (edge.toId === targetId) {
        const path: string[] = [targetId];
        let cursor = targetId;
        while (parent.has(cursor)) {
          const prev = parent.get(cursor);
          if (prev === undefined) break;
          path.push(prev);
          cursor = prev;
        }
        path.reverse();
        return path;
      }
      queue.push(edge.toId);
    }
  }

  return null;
}

const MAX_PATHS_PER_PAIR = 64;

/**
 * Enumerate all simple directed propagation paths from `sourceEvidenceId` to `targetClaimId`.
 * Capped safely at MAX_PATHS_PER_PAIR to guard against synthetic adversarial dense DAGs.
 */
export function findPropagationPaths(
  index: GraphIndex,
  sourceEvidenceId: string,
  targetClaimId: string,
): PropagationPath[] {
  const results: PropagationPath[] = [];
  const nodeStack: string[] = [sourceEvidenceId];
  const argStack: string[] = [];
  const relStack: ArgumentRelation[] = [];
  const onPath = new Set<string>([sourceEvidenceId]);

  const dfs = (current: string): void => {
    if (results.length >= MAX_PATHS_PER_PAIR) return;
    const edges = index.outgoing.get(current) ?? [];
    for (const edge of edges) {
      if (results.length >= MAX_PATHS_PER_PAIR) return;
      if (onPath.has(edge.toId)) continue;

      nodeStack.push(edge.toId);
      argStack.push(edge.id);
      relStack.push(edge.relation);
      onPath.add(edge.toId);

      if (edge.toId === targetClaimId) {
        results.push({
          sourceEvidenceId,
          nodeIds: [...nodeStack],
          argumentIds: [...argStack],
          relations: [...relStack],
          netPolarity: computePathPolarity(relStack),
        });
      } else {
        dfs(edge.toId);
      }

      onPath.delete(edge.toId);
      relStack.pop();
      argStack.pop();
      nodeStack.pop();
    }
  };

  dfs(sourceEvidenceId);

  results.sort(
    (a, b) =>
      a.argumentIds.length - b.argumentIds.length ||
      compareIds(a.sourceEvidenceId, b.sourceEvidenceId) ||
      compareIds(a.argumentIds.join(','), b.argumentIds.join(',')),
  );

  return results;
}
