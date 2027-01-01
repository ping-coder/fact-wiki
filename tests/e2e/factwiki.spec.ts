import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { startStaticServer, type StaticServerHandle } from './staticServer.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../..');
const DIST_DIR = path.join(REPO_ROOT, 'apps', 'web', 'dist');

const LIVE_URL = process.env.FACTWIKI_E2E_URL;
const BASE_PATH = process.env.FACTWIKI_E2E_BASE ?? '/';
const SCREENSHOT_DIR = process.env.FACTWIKI_SCREENSHOT_DIR;

const MISSING_EVENT_SLUGS = [
  'nonexistent-archive-entry',
  'missing-chronicle-0000',
  'unlisted-sample-slug',
] as const;

/**
 * Isolated fictional test fixture identifiers & production-only forbidden
 * preview-mode markers. Broad real historical person/event keywords are
 * intentionally excluded so signed-off historical entries are never falsely
 * blocked; release integrity is enforced by `data/published-manifest.json`.
 */
const FORBIDDEN_PRODUCTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'fictional-fixture',
    regex:
      /fictional-chronicle-1042|阿斯托利亚古钟|astoria\s+bell|ev-fictional-foundry-seal|cl-fictional-bell-1042/i,
  },
  {
    label: 'preview-mode-leak',
    regex: /preview-mode-banner|私有预演模式|未发布草稿，仅限内部审阅/i,
  },
];

let serverHandle: StaticServerHandle | null = null;
let appBaseUrl = '';

interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  failedResponses: string[];
  failedRequests: string[];
  leakedAssets: string[];
}

function attachErrorCollector(page: Page): ErrorCollector {
  const collector: ErrorCollector = {
    consoleErrors: [],
    pageErrors: [],
    failedResponses: [],
    failedRequests: [],
    leakedAssets: [],
  };
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      collector.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    collector.pageErrors.push(err.message);
  });
  page.on('response', async (res) => {
    if (res.status() >= 400) {
      collector.failedResponses.push(`${res.status()} ${res.url()}`);
      return;
    }
    const contentType = res.headers()['content-type'] ?? '';
    if (
      /text\/html|javascript|text\/css|application\/json/i.test(contentType)
    ) {
      try {
        const body = await res.text();
        for (const { label, regex } of FORBIDDEN_PRODUCTION_PATTERNS) {
          const m = body.match(regex);
          if (m) {
            collector.leakedAssets.push(
              `${res.url()} matched [${label}]: "${m[0]}"`,
            );
          }
        }
      } catch {
        // ignore body read errors on redirected/aborted responses
      }
    }
  });
  page.on('requestfailed', (req) => {
    collector.failedRequests.push(
      `${req.failure()?.errorText ?? 'FAILED'} ${req.url()}`,
    );
  });
  return collector;
}

function assertNoRuntimeErrors(collector: ErrorCollector, label: string): void {
  expect(
    collector.consoleErrors,
    `[${label}] console.error must be empty`,
  ).toEqual([]);
  expect(
    collector.pageErrors,
    `[${label}] uncaught pageerror must be empty`,
  ).toEqual([]);
  expect(
    collector.failedResponses,
    `[${label}] HTTP >= 400 responses must be empty`,
  ).toEqual([]);
  expect(
    collector.failedRequests,
    `[${label}] failed network requests must be empty`,
  ).toEqual([]);
  expect(
    collector.leakedAssets,
    `[${label}] loaded network assets must have zero fictional or preview leaks`,
  ).toEqual([]);
}

async function assertNoHorizontalOverflow(
  page: Page,
  label: string,
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `[${label}] horizontal overflow detected (${metrics.scrollWidth} > ${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function assertNoHeaderOrMetricOverlap(
  page: Page,
  label: string,
): Promise<void> {
  const overlaps = await page.evaluate(() => {
    const issues: string[] = [];
    const checkSiblingOverlaps = (selector: string, groupName: string) => {
      const els = Array.from(document.querySelectorAll(selector)).filter(
        (el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.visibility !== 'hidden' &&
            style.display !== 'none'
          );
        },
      );
      for (let i = 0; i < els.length; i += 1) {
        const a = els[i]!.getBoundingClientRect();
        for (let j = i + 1; j < els.length; j += 1) {
          const b = els[j]!.getBoundingClientRect();
          const xOverlap = a.left < b.right - 1 && a.right > b.left + 1;
          const yOverlap = a.top < b.bottom - 1 && a.bottom > b.top + 1;
          if (xOverlap && yOverlap) {
            issues.push(`${groupName}[${i}] overlaps ${groupName}[${j}]`);
          }
        }
      }
    };

    checkSiblingOverlaps('header nav > *', 'header-nav');
    checkSiblingOverlaps('[data-testid="archive-stats"] > *', 'archive-stats');
    return issues;
  });

  expect(overlaps, `[${label}] UI elements must not overlap`).toEqual([]);
}

async function assertNoForbiddenProductionTextOnPage(
  page: Page,
  label: string,
): Promise<void> {
  const bodyText = await page.evaluate(() => document.body.innerText);
  for (const { label: patternLabel, regex } of FORBIDDEN_PRODUCTION_PATTERNS) {
    const match = bodyText.match(regex);
    expect(
      match,
      `[${label}] visible page text matched forbidden pattern [${patternLabel}]`,
    ).toBeNull();
  }
}

async function maybeSaveScreenshot(
  page: Page,
  filename: string,
  fullPage = false,
): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage,
  });
}

test.beforeAll(async () => {
  if (LIVE_URL) {
    appBaseUrl = LIVE_URL.endsWith('/') ? LIVE_URL : `${LIVE_URL}/`;
  } else {
    serverHandle = await startStaticServer(DIST_DIR, BASE_PATH);
    appBaseUrl = serverHandle.url;
  }
});

test.afterAll(async () => {
  if (serverHandle) {
    await serverHandle.close();
    serverHandle = null;
  }
});

test.describe('FactWiki Production Archive & Regression QA', () => {
  test('Home renders clean 0-record empty state, genuine 0 stats, zero preview banner, and light/dark themes across desktop & mobile', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(appBaseUrl, { waitUntil: 'networkidle' });

    // Production build must NOT render any preview banner
    await expect(page.getByTestId('preview-mode-banner')).toHaveCount(0);
    await expect(page.locator('[data-preview-disabled="true"]')).toHaveCount(0);
    await expect(page.getByTestId('header-repo-link')).toHaveAttribute(
      'href',
      'https://github.com/ping-coder/fact-wiki',
    );

    // Verify compiled data/index.json returned over HTTP has 0 events & all 0 stats
    const indexPayload = await page.evaluate(async () => {
      const res = await fetch('data/index.json', { cache: 'no-cache' });
      return res.json();
    });
    expect(indexPayload.events).toEqual([]);
    expect(indexPayload.stats).toEqual({
      totalEvents: 0,
      totalSources: 0,
      totalEvidence: 0,
      totalSubClaims: 0,
      totalConclusions: 0,
      totalArguments: 0,
      totalKeystones: 0,
    });

    // Archive-wide stats strip displays genuine 0 counts
    const stats = page.getByTestId('archive-stats');
    await expect(stats).toBeVisible();
    const statValues = await stats
      .locator('.font-mono-tabular.text-2xl')
      .allTextContents();
    expect(statValues.map((s) => s.trim())).toEqual(['0', '0', '0', '0', '0']);

    // Empty catalog state & zero event cards
    const emptyState = page.getByTestId('empty-archive-state');
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText('当前公开库暂无史实条目');
    await expect(page.locator('[data-testid^="event-card-"]')).toHaveCount(0);

    // Search input has clean placeholder and works cleanly with 0 records
    const searchInput = page.getByTestId('home-search-input');
    const placeholder = (await searchInput.getAttribute('placeholder')) ?? '';
    for (const { regex } of FORBIDDEN_PRODUCTION_PATTERNS) {
      expect(placeholder).not.toMatch(regex);
    }
    await searchInput.fill('测试检索');
    await expect(emptyState).toContainText('暂无可匹配的检索结果');
    await page.getByRole('button', { name: '清空检索' }).click();
    await expect(searchInput).toHaveValue('');

    // Verify document title & OG/share meta tags are clean
    await expect(page).toHaveTitle('史鉴 FactWiki · 可证伪史实维基');
    const metaValues = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          'meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]',
        ),
      ).map((m) => m.getAttribute('content') ?? ''),
    );
    expect(metaValues.length).toBeGreaterThanOrEqual(5);
    for (const content of metaValues) {
      for (const { regex } of FORBIDDEN_PRODUCTION_PATTERNS) {
        expect(content).not.toMatch(regex);
      }
    }

    await assertNoForbiddenProductionTextOnPage(page, 'Home Desktop Light');
    await assertNoHorizontalOverflow(page, 'Home Desktop Light');
    await assertNoHeaderOrMetricOverlap(page, 'Home Desktop Light');
    await maybeSaveScreenshot(page, 'empty-01-home-desktop-light.png', false);

    // Dark theme toggle check
    const bgBefore = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.waitForTimeout(300);
    const bgAfter = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(bgAfter).not.toBe(bgBefore);
    await assertNoHorizontalOverflow(page, 'Home Desktop Dark');
    await assertNoHeaderOrMetricOverlap(page, 'Home Desktop Dark');
    await maybeSaveScreenshot(page, 'empty-02-home-desktop-dark.png', false);

    // Mobile viewport (390x844) in Dark & Light
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'Home Mobile Dark');
    await assertNoHeaderOrMetricOverlap(page, 'Home Mobile Dark');
    await maybeSaveScreenshot(page, 'empty-03-home-mobile-dark.png', false);

    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.waitForTimeout(250);
    await assertNoHorizontalOverflow(page, 'Home Mobile Light');
    await assertNoHeaderOrMetricOverlap(page, 'Home Mobile Light');
    await maybeSaveScreenshot(page, 'empty-04-home-mobile-light.png', false);

    assertNoRuntimeErrors(errors, 'Home Empty State Desktop & Mobile');
  });

  test('Missing event direct links, subpaths, and query params render clean not-found state with 0 HTTP 404s', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const missingUrls = [
      ...MISSING_EVENT_SLUGS.map((slug) => `${appBaseUrl}#/event/${slug}`),
      `${appBaseUrl}#/event/${MISSING_EVENT_SLUGS[0]}/graph`,
      `${appBaseUrl}#/events/${MISSING_EVENT_SLUGS[2]}`,
      `${appBaseUrl}#/?event=${MISSING_EVENT_SLUGS[1]}`,
      `${appBaseUrl}?event=${MISSING_EVENT_SLUGS[2]}`,
    ];

    for (const url of missingUrls) {
      await page.goto(url, { waitUntil: 'networkidle' });
      const notFound = page.getByTestId('event-not-found');
      await expect(notFound).toBeVisible();
      await expect(notFound).toContainText('该史实条目不存在');
      await expect(notFound).toContainText('当前公开库暂无史实条目');
      await assertNoForbiddenProductionTextOnPage(page, `Missing Route ${url}`);
      await assertNoHorizontalOverflow(page, `Missing Route ${url}`);
    }

    await maybeSaveScreenshot(page, 'empty-05-legacy-route-desktop.png', false);

    // Clicking back-to-home returns cleanly to the empty HomePage
    await page.getByTestId('back-to-home').click();
    await expect(page.getByTestId('empty-archive-state')).toBeVisible();

    // Mobile check on a missing direct link
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${appBaseUrl}#/event/${MISSING_EVENT_SLUGS[0]}`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('event-not-found')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Missing Route Mobile 390');
    await maybeSaveScreenshot(page, 'empty-06-legacy-route-mobile.png', false);

    // Unknown route redirects cleanly to Home empty state
    await page.goto(`${appBaseUrl}#/unknown-legacy-view`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('empty-archive-state')).toBeVisible();

    assertNoRuntimeErrors(errors, 'Missing Direct Links');
  });

  test('Pre-seeded legacy client cache/storage keys are purged on startup while preserving theme and sibling-repo keys', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto(appBaseUrl, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      localStorage.removeItem('factwiki-storage-version');
      localStorage.setItem('factwiki-theme', 'dark');
      localStorage.setItem('factwiki-last-event', 'legacy-event-id');
      localStorage.setItem('factwiki-sandbox-cache', '{"stale":true}');
      localStorage.setItem('fw-cached-index', '{"events":[1,2,3,4]}');
      localStorage.setItem('sibling-app-setting', 'keep-intact');

      sessionStorage.setItem('factwiki-session-overrides', '{"stale":1}');
      sessionStorage.setItem('sibling-session-key', 'keep-intact');

      if (typeof caches !== 'undefined') {
        const cache = await caches.open('factwiki-legacy-v1');
        await cache.put(
          new Request(window.location.href),
          new Response('stale-html'),
        );
      }
    });

    await page.reload({ waitUntil: 'networkidle' });

    const state = await page.evaluate(async () => {
      const cacheNames =
        typeof caches !== 'undefined' ? await caches.keys() : [];
      return {
        version: localStorage.getItem('factwiki-storage-version'),
        theme: localStorage.getItem('factwiki-theme'),
        hasDarkClass: document.documentElement.classList.contains('dark'),
        lastEvent: localStorage.getItem('factwiki-last-event'),
        sandboxCache: localStorage.getItem('factwiki-sandbox-cache'),
        fwCachedIndex: localStorage.getItem('fw-cached-index'),
        siblingLocal: localStorage.getItem('sibling-app-setting'),
        sessionOverrides: sessionStorage.getItem('factwiki-session-overrides'),
        siblingSession: sessionStorage.getItem('sibling-session-key'),
        hasLegacyCache: cacheNames.includes('factwiki-legacy-v1'),
      };
    });

    expect(state.version).toBe('2');
    expect(state.theme).toBe('dark');
    expect(state.hasDarkClass).toBe(true);
    expect(state.lastEvent).toBeNull();
    expect(state.sandboxCache).toBeNull();
    expect(state.fwCachedIndex).toBeNull();
    expect(state.siblingLocal).toBe('keep-intact');
    expect(state.sessionOverrides).toBeNull();
    expect(state.siblingSession).toBe('keep-intact');
    expect(state.hasLegacyCache).toBe(false);

    await expect(page.getByTestId('empty-archive-state')).toBeVisible();
    assertNoRuntimeErrors(errors, 'Client Cache Migration');
  });

  test('Methodology page & live @factwiki/engine TMS playground remain fully functional across desktop & mobile', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appBaseUrl}#/methodology`, { waitUntil: 'networkidle' });

    await expect(page.getByTestId('methodology-page')).toBeVisible();
    await expect(page.getByTestId('preview-mode-banner')).toHaveCount(0);
    await expect(page.getByTestId('methodology-repo-link')).toHaveAttribute(
      'href',
      'https://github.com/ping-coder/fact-wiki',
    );

    const pgConclusion = page.getByTestId('playground-conclusion');
    await expect(pgConclusion).toBeVisible();

    await page
      .getByRole('button', { name: '演示：推翻必要前提（崩塌）' })
      .click();
    await expect(pgConclusion).toContainText('结论崩塌');
    await expect(pgConclusion).toContainText('上游必要前提断裂触发多米诺崩塌');

    await page.getByRole('button', { name: '演示：推翻反证（复权）' }).click();
    await expect(pgConclusion).toContainText('去反驳复权');

    await page.getByRole('button', { name: '重置' }).click();
    await assertNoForbiddenProductionTextOnPage(page, 'Methodology Desktop');
    await assertNoHorizontalOverflow(page, 'Methodology Desktop');
    await maybeSaveScreenshot(page, 'empty-07-methodology-desktop.png', false);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'Methodology Mobile 390');
    await maybeSaveScreenshot(page, 'empty-08-methodology-mobile.png', false);

    assertNoRuntimeErrors(errors, 'Methodology Playground');
  });
});
