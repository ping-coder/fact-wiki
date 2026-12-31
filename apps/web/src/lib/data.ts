import type { CompiledEvent, CompiledSiteIndex, EventData } from '@factwiki/schema';

let cachedSiteIndex: CompiledSiteIndex | null = null;
const cachedEvents = new Map<string, CompiledEvent>();

function getDataBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? `${base}data/` : `${base}/data/`;
}

export async function fetchSiteIndex(): Promise<CompiledSiteIndex> {
  if (cachedSiteIndex) return cachedSiteIndex;
  const url = `${getDataBaseUrl()}index.json`;
  const res = await fetch(url);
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
  const url = `${getDataBaseUrl()}events/${encodeURIComponent(eventId)}.json`;
  const res = await fetch(url);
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
