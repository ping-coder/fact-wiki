import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { startStaticServer, type StaticServerHandle } from './staticServer.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const CLI_ENTRY = path.join(REPO_ROOT, 'packages', 'cli', 'src', 'cli.ts');
const TSX_BIN = path.join(REPO_ROOT, 'node_modules', '.bin', 'tsx');
const VITE_BIN = path.join(WEB_DIR, 'node_modules', '.bin', 'vite');
const LIVE_URL = process.env.FACTWIKI_E2E_URL;

const MISSING_EVENT_SLUGS = [
  'nonexistent-archive-entry',
  'missing-chronicle-0000',
  'unlisted-sample-slug',
] as const;

interface RuntimeCollector {
  consoleErrors: string[];
  pageErrors: string[];
  failedResponses: string[];
  failedRequests: string[];
}

function attachCollector(page: Page): RuntimeCollector {
  const c: RuntimeCollector = {
    consoleErrors: [],
    pageErrors: [],
    failedResponses: [],
    failedRequests: [],
  };
  page.on('console', (msg) => {
    if (msg.type() === 'error') c.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => c.pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400) {
      c.failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    c.failedRequests.push(`${req.failure()?.errorText ?? 'FAILED'} ${req.url()}`);
  });
  return c;
}

function assertCleanRuntime(c: RuntimeCollector, label: string): void {
  expect(c.consoleErrors, `[${label}] console errors`).toEqual([]);
  expect(c.pageErrors, `[${label}] page errors`).toEqual([]);
  expect(c.failedResponses, `[${label}] HTTP >= 400`).toEqual([]);
  expect(c.failedRequests, `[${label}] failed requests`).toEqual([]);
}

async function assertNoOverflow(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    m.scrollWidth,
    `[${label}] horizontal overflow (${m.scrollWidth} > ${m.innerWidth})`,
  ).toBeLessThanOrEqual(m.innerWidth + 1);
}

test.describe('FactWiki Isolated 0-Event Empty Archive Regression', () => {
  test.skip(Boolean(LIVE_URL), 'Isolated empty-corpus E2E runs locally only');

  let tmpRoot = '';
  let server: StaticServerHandle | null = null;

  test.beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'factwiki-empty-e2e-'));
    const emptyEventsDir = path.join(tmpRoot, 'events');
    const emptyManifestPath = path.join(tmpRoot, 'published-manifest.json');
    const distDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(emptyEventsDir, { recursive: true });
    fs.writeFileSync(
      emptyManifestPath,
      JSON.stringify({ schemaVersion: '1.0.0', events: [] }, null, 2),
      'utf8',
    );

    execFileSync(VITE_BIN, ['build', '--outDir', distDir], {
      cwd: WEB_DIR,
      env: { ...process.env, FACTWIKI_BASE: '/' },
      stdio: 'pipe',
    });

    execFileSync(
      TSX_BIN,
      [
        CLI_ENTRY,
        'build',
        '--data-dir',
        emptyEventsDir,
        '--out-dir',
        path.join(distDir, 'data'),
        '--manifest',
        emptyManifestPath,
      ],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    );

    server = await startStaticServer(distDir, '/');
  });

  test.afterAll(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test('Renders 6-tile all-0 stats, hides dual-system/hot cards, and shows clean empty states across all archive routes on desktop & mobile', async ({
    page,
  }) => {
    const c = attachCollector(page);
    const baseUrl = server!.url;

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    const stats = page.getByTestId('archive-stats');
    await expect(stats).toBeVisible();
    const values = await stats
      .locator('.font-mono-tabular.text-2xl')
      .allTextContents();
    expect(values.map((v) => v.trim())).toEqual(['0', '0', '0', '0', '0', '0']);

    await expect(page.getByTestId('empty-archive-state')).toBeVisible();
    await expect(page.getByTestId('home-dual-guide')).toHaveCount(0);
    await expect(page.getByTestId('home-hot-section')).toHaveCount(0);
    await expect(page.getByTestId('home-latest-section')).toHaveCount(0);
    await expect(page.locator('[data-testid^="event-card-"]')).toHaveCount(0);
    await assertNoOverflow(page, 'Empty Home Desktop');

    // Archive Catalog empty state
    await page.goto(`${baseUrl}#/archive`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('archive-empty-state')).toBeVisible();
    await assertNoOverflow(page, 'Empty Archive Catalog Desktop');

    // Figures Directory empty state
    await page.goto(`${baseUrl}#/archive/figures`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('figures-empty-state')).toBeVisible();
    await assertNoOverflow(page, 'Empty Figures Desktop');

    // Chronicle empty state (no infinite redirect)
    await page.goto(`${baseUrl}#/archive/chronicle`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-empty-state')).toBeVisible();
    await assertNoOverflow(page, 'Empty Chronicle Desktop');

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('empty-archive-state')).toBeVisible();
    await assertNoOverflow(page, 'Empty Home Mobile');

    await page.goto(`${baseUrl}#/archive/chronicle`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-empty-state')).toBeVisible();
    await assertNoOverflow(page, 'Empty Chronicle Mobile');

    assertCleanRuntime(c, 'Empty Archive Routes');
  });

  test('Handles missing direct links with 0 HTTP 404s and preserves client storageMigration v2', async ({
    page,
  }) => {
    const c = attachCollector(page);
    const baseUrl = server!.url;
    await page.setViewportSize({ width: 1440, height: 900 });

    const missingUrls = [
      ...MISSING_EVENT_SLUGS.map((slug) => `${baseUrl}#/event/${slug}`),
      `${baseUrl}#/event/${MISSING_EVENT_SLUGS[0]}/graph`,
      `${baseUrl}#/events/${MISSING_EVENT_SLUGS[2]}`,
      `${baseUrl}#/?event=${MISSING_EVENT_SLUGS[1]}`,
      `${baseUrl}?event=${MISSING_EVENT_SLUGS[2]}`,
    ];

    for (const url of missingUrls) {
      await page.goto(url, { waitUntil: 'networkidle' });
      const notFound = page.getByTestId('event-not-found');
      await expect(notFound).toBeVisible();
      await expect(notFound).toContainText('该史实条目不存在');
    }

    await page.getByTestId('back-to-home').click();
    await expect(page.getByTestId('empty-archive-state')).toBeVisible();

    // Verify storageMigration v2 purges stale factwiki keys while keeping theme & sibling keys
    await page.evaluate(async () => {
      localStorage.removeItem('factwiki-storage-version');
      localStorage.setItem('factwiki-theme', 'dark');
      localStorage.setItem('factwiki-last-event', 'legacy-id');
      localStorage.setItem('fw-cached-index', '{"stale":true}');
      localStorage.setItem('sibling-app-setting', 'keep-intact');
      sessionStorage.setItem('factwiki-session-overrides', '{"stale":1}');
      sessionStorage.setItem('sibling-session-key', 'keep-intact');
    });

    await page.reload({ waitUntil: 'networkidle' });

    const migrated = await page.evaluate(() => ({
      version: localStorage.getItem('factwiki-storage-version'),
      theme: localStorage.getItem('factwiki-theme'),
      hasDark: document.documentElement.classList.contains('dark'),
      lastEvent: localStorage.getItem('factwiki-last-event'),
      fwCached: localStorage.getItem('fw-cached-index'),
      siblingLocal: localStorage.getItem('sibling-app-setting'),
      sessionOv: sessionStorage.getItem('factwiki-session-overrides'),
      siblingSession: sessionStorage.getItem('sibling-session-key'),
    }));

    expect(migrated).toEqual({
      version: '2',
      theme: 'dark',
      hasDark: true,
      lastEvent: null,
      fwCached: null,
      siblingLocal: 'keep-intact',
      sessionOv: null,
      siblingSession: 'keep-intact',
    });

    assertCleanRuntime(c, 'Empty Archive Missing Links & Storage Migration');
  });
});
