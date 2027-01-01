/**
 * Versioned client storage & cache cleanup migration for FactWiki.
 *
 * Scoped strictly to FactWiki keys/caches/service-worker scopes so sibling apps
 * hosted on the same GitHub Pages origin (`ping-coder.github.io`) are never touched.
 */

export const CLIENT_STORAGE_VERSION = '2';
export const STORAGE_VERSION_KEY = 'factwiki-storage-version';
export const THEME_STORAGE_KEY = 'factwiki-theme';

const FACTWIKI_KEY_PATTERN = /^(?:factwiki|fact-wiki|fact_wiki|fw[-_:])/i;
const FACTWIKI_CACHE_PATTERN = /^(?:factwiki|fact-wiki|fact_wiki|fw[-_:])/i;

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CacheMigrationReport {
  migrated: boolean;
  removedLocalKeys: string[];
  removedSessionKeys: string[];
}

let migratedInThisSession = false;

export function didMigrateClientCache(): boolean {
  return migratedInThisSession;
}

export function isFactWikiScopedKey(key: string): boolean {
  return FACTWIKI_KEY_PATTERN.test(key);
}

function listScopedKeys(storage: StorageLike): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k !== null && isFactWikiScopedKey(k)) {
      keys.push(k);
    }
  }
  return keys;
}

export function migrateStorage(
  local: StorageLike | null,
  session: StorageLike | null,
): CacheMigrationReport {
  const removedLocalKeys: string[] = [];
  const removedSessionKeys: string[] = [];

  if (!local) {
    return { migrated: false, removedLocalKeys, removedSessionKeys };
  }

  let currentVersion: string | null = null;
  try {
    currentVersion = local.getItem(STORAGE_VERSION_KEY);
  } catch {
    return { migrated: false, removedLocalKeys, removedSessionKeys };
  }

  if (currentVersion === CLIENT_STORAGE_VERSION) {
    return { migrated: false, removedLocalKeys, removedSessionKeys };
  }

  try {
    for (const key of listScopedKeys(local)) {
      if (key === STORAGE_VERSION_KEY) continue;
      if (key === THEME_STORAGE_KEY) {
        const val = local.getItem(key);
        if (val === 'light' || val === 'dark') {
          continue;
        }
      }
      local.removeItem(key);
      removedLocalKeys.push(key);
    }
    local.setItem(STORAGE_VERSION_KEY, CLIENT_STORAGE_VERSION);
  } catch {
    // ignore storage quota/privacy errors
  }

  if (session) {
    try {
      for (const key of listScopedKeys(session)) {
        session.removeItem(key);
        removedSessionKeys.push(key);
      }
    } catch {
      // ignore storage errors
    }
  }

  return {
    migrated: true,
    removedLocalKeys,
    removedSessionKeys,
  };
}

async function cleanupBrowserCachesAndWorkers(baseUrl: string): Promise<void> {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
    try {
      const names = await caches.keys();
      await Promise.all(
        names.map(async (name) => {
          if (FACTWIKI_CACHE_PATTERN.test(name)) {
            await caches.delete(name);
            return;
          }
          // For unnamed/generic caches on the same origin, delete only requests under our app basePath
          try {
            const cache = await caches.open(name);
            const reqs = await cache.keys();
            await Promise.all(
              reqs.map(async (req) => {
                const reqUrl = new URL(req.url);
                if (reqUrl.pathname.startsWith(normalizedBase)) {
                  await cache.delete(req);
                }
              }),
            );
          } catch {
            // ignore inaccessible cache
          }
        }),
      );
    } catch {
      // ignore Cache API errors
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof navigator.serviceWorker.getRegistrations === 'function'
  ) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      const targetScopePrefix = new URL(
        normalizedBase,
        window.location.origin,
      ).href;
      await Promise.all(
        regs
          .filter((reg) => reg.scope.startsWith(targetScopePrefix))
          .map((reg) => reg.unregister()),
      );
    } catch {
      // ignore Service Worker errors
    }
  }

  if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      for (const db of dbs) {
        if (db.name && FACTWIKI_KEY_PATTERN.test(db.name)) {
          indexedDB.deleteDatabase(db.name);
        }
      }
    } catch {
      // ignore IndexedDB errors
    }
  }
}

export function runClientCacheMigration(baseUrl = '/'): CacheMigrationReport {
  if (typeof window === 'undefined') {
    return { migrated: false, removedLocalKeys: [], removedSessionKeys: [] };
  }

  let local: StorageLike | null = null;
  let session: StorageLike | null = null;
  try {
    local = window.localStorage;
  } catch {
    local = null;
  }
  try {
    session = window.sessionStorage;
  } catch {
    session = null;
  }

  const report = migrateStorage(local, session);
  if (report.migrated) {
    migratedInThisSession = true;
    void cleanupBrowserCachesAndWorkers(baseUrl);
  }
  return report;
}
