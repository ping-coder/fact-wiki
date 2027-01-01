import type { CompiledEvent, CompiledSiteIndex, EventData } from '@factwiki/schema';
import { didMigrateClientCache } from './storageMigration';

let cachedSiteIndex: CompiledSiteIndex | null = null;
const cachedEvents = new Map<string, CompiledEvent>();

export class EventNotFoundError extends Error {
  readonly eventId: string;
  readonly emptyArchive: boolean;

  constructor(eventId: string, emptyArchive: boolean) {
    super(
      emptyArchive
        ? '当前公开库暂无史实条目，该条目链接已失效。'
        : `未能找到事件档案「${eventId}」。`,
    );
    this.name = 'EventNotFoundError';
    this.eventId = eventId;
    this.emptyArchive = emptyArchive;
  }
}

function getDataBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? `${base}data/` : `${base}/data/`;
}

export function clearDataCache(): void {
  cachedSiteIndex = null;
  cachedEvents.clear();
}

export async function fetchSiteIndex(): Promise<CompiledSiteIndex> {
  if (cachedSiteIndex) return cachedSiteIndex;
  const url = `${getDataBaseUrl()}index.json`;
  const res = await fetch(url, {
    cache: didMigrateClientCache() ? 'reload' : 'no-cache',
  });
  if (!res.ok) {
    throw new Error(`无法加载史实档案索引 (${res.status}): ${url}`);
  }
  const data = (await res.json()) as CompiledSiteIndex;
  cachedSiteIndex = data;
  return data;
}

export async function fetchCompiledEvent(eventId: string): Promise<CompiledEvent> {
  const cached = cachedEvents.get(eventId);
  if (cached) return cached;

  // Check site index first so retired/missing direct links return a clean
  // not-found state without triggering a 404 network error.
  const index = await fetchSiteIndex();
  const exists = index.events.some((ev) => ev.id === eventId);
  if (!exists) {
    throw new EventNotFoundError(eventId, index.events.length === 0);
  }

  const url = `${getDataBaseUrl()}events/${encodeURIComponent(eventId)}.json`;
  const res = await fetch(url, { cache: 'no-cache' });
  if (res.status === 404) {
    throw new EventNotFoundError(eventId, index.events.length === 0);
  }
  if (!res.ok) {
    throw new Error(`无法加载事件档案「${eventId}」(${res.status})`);
  }
  const data = (await res.json()) as CompiledEvent;
  cachedEvents.set(eventId, data);
  return data;
}

export function toEventData(compiled: CompiledEvent): EventData {
  return {
    event: compiled.event,
    sources: compiled.sources,
    evidence: compiled.evidence,
    claims: compiled.claims,
    arguments: compiled.arguments,
    timeline: compiled.timeline,
    perspectives: compiled.perspectives,
  };
}
