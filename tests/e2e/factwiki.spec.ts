import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { startStaticServer, type StaticServerHandle } from './staticServer.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '../..');
const DIST_DIR = path.join(REPO_ROOT, 'apps', 'web', 'dist');

const LIVE_URL = process.env.FACTWIKI_E2E_URL;
const SCREENSHOT_DIR = process.env.FACTWIKI_SCREENSHOT_DIR;

function detectDistBasePath(): string {
  if (process.env.FACTWIKI_E2E_BASE) {
    return process.env.FACTWIKI_E2E_BASE;
  }
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    if (html.includes('/fact-wiki/assets/')) {
      return '/fact-wiki/';
    }
  }
  return '/';
}

const MISSING_EVENT_SLUGS = [
  'nonexistent-archive-entry',
  'missing-chronicle-0000',
] as const;

const FORBIDDEN_PRODUCTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'fictional-fixture',
    regex:
      /fictional-chronicle-1042|阿斯托利亚古钟|astoria\s+bell|ev-fictional-foundry-seal|cl-fictional-bell-1042/i,
  },
  {
    label: 'preview-mode-leak',
    regex:
      /preview-mode-banner|preview-draft-badge|私有预演模式|未发布草稿，仅限内部审阅/i,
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
    if (msg.type() === 'error') collector.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => collector.pageErrors.push(err.message));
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
  expect(collector.consoleErrors, `[${label}] console.error`).toEqual([]);
  expect(collector.pageErrors, `[${label}] uncaught pageerror`).toEqual([]);
  expect(collector.failedResponses, `[${label}] HTTP >= 400`).toEqual([]);
  expect(collector.failedRequests, `[${label}] failed requests`).toEqual([]);
  expect(collector.leakedAssets, `[${label}] zero production leaks`).toEqual([]);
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
    `[${label}] horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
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
      `[${label}] visible text matched forbidden pattern [${patternLabel}]`,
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
    serverHandle = await startStaticServer(DIST_DIR, detectDistBasePath());
    appBaseUrl = serverHandle.url;
  }
});

test.afterAll(async () => {
  if (serverHandle) {
    await serverHandle.close();
    serverHandle = null;
  }
});

test.describe('FactWiki Production Archive & Dual-System Guide QA', () => {
  test('Home renders v1.1.0 index, 6-tile metrics, dual-system guide, deduplicated 2+2 showcase, light/dark themes across desktop & mobile', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(appBaseUrl, { waitUntil: 'networkidle' });

    // Zero preview controls in production
    await expect(page.getByTestId('preview-mode-banner')).toHaveCount(0);
    await expect(page.getByTestId('preview-draft-badge')).toHaveCount(0);
    await expect(page.locator('[data-preview-disabled="true"]')).toHaveCount(0);
    await expect(page.getByTestId('header-repo-link')).toHaveAttribute(
      'href',
      'https://github.com/ping-coder/fact-wiki',
    );

    // Verify compiled data/index.json (1.1.0) & data/chronicle.json (1.0.0) over HTTP
    const { indexPayload, chronicleStatus, chroniclePayload } =
      await page.evaluate(async () => {
        const idxRes = await fetch('data/index.json', { cache: 'no-cache' });
        const chrRes = await fetch('data/chronicle.json', { cache: 'no-cache' });
        return {
          indexPayload: await idxRes.json(),
          chronicleStatus: chrRes.status,
          chroniclePayload: await chrRes.json(),
        };
      });

    expect(indexPayload.schemaVersion).toBe('1.1.0');
    expect(indexPayload.events.length).toBeGreaterThanOrEqual(4);
    expect(indexPayload.stats.totalEvents).toBe(indexPayload.events.length);
    expect(chronicleStatus).toBe(200);
    expect(chroniclePayload.schemaVersion).toBe('1.0.0');
    expect(chroniclePayload.entries.length).toBeGreaterThanOrEqual(35);

    // 6-tile stats strip
    const stats = page.getByTestId('archive-stats');
    await expect(stats).toBeVisible();
    const statValues = await stats
      .locator('.font-mono-tabular.text-2xl')
      .allTextContents();
    expect(statValues).toHaveLength(6);
    expect(Number(statValues[0])).toBe(indexPayload.stats.totalEvents);
    expect(Number(statValues[5])).toBe(indexPayload.stats.totalFigures);

    // Dual-system quick guide cards visible
    await expect(page.getByTestId('home-dual-guide')).toBeVisible();

    // Hot & Latest showcase sections (2+2 deduplicated when 4 events)
    await expect(page.getByTestId('home-hot-section')).toBeVisible();
    await expect(page.getByTestId('home-latest-section')).toBeVisible();
    if (indexPayload.events.length === 4) {
      const hotIds = await page
        .getByTestId('home-hot-section')
        .locator('[data-testid^="event-card-"]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
      const latestIds = await page
        .getByTestId('home-latest-section')
        .locator('[data-testid^="event-card-"]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
      expect(hotIds).toHaveLength(2);
      expect(latestIds).toHaveLength(2);
      expect(new Set([...hotIds, ...latestIds]).size).toBe(4);
    }

    await assertNoForbiddenProductionTextOnPage(page, 'Home Desktop Light');
    await assertNoHorizontalOverflow(page, 'Home Desktop Light');
    await assertNoHeaderOrMetricOverlap(page, 'Home Desktop Light');
    await maybeSaveScreenshot(page, 'prod-01-home-desktop-light.png', false);

    // Dark theme toggle check
    const bgBefore = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.waitForTimeout(250);
    const bgAfter = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(bgAfter).not.toBe(bgBefore);
    await assertNoHorizontalOverflow(page, 'Home Desktop Dark');
    await assertNoHeaderOrMetricOverlap(page, 'Home Desktop Dark');
    await maybeSaveScreenshot(page, 'prod-02-home-desktop-dark.png', false);

    // Mobile 390x844 (Dark & Light)
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'Home Mobile Dark');
    await assertNoHeaderOrMetricOverlap(page, 'Home Mobile Dark');
    await maybeSaveScreenshot(page, 'prod-03-home-mobile-dark.png', false);

    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Home Mobile Light');
    await assertNoHeaderOrMetricOverlap(page, 'Home Mobile Light');
    await maybeSaveScreenshot(page, 'prod-04-home-mobile-light.png', false);

    assertNoRuntimeErrors(errors, 'Production Home Desktop & Mobile');
  });

  test('Archive catalog, Biographical guide (PR-1 empty / PR-3+ populated), Chronicle 1906/1936/1908, and Event timeline deep link work across desktop & mobile', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Archive catalog (#/archive)
    await page.goto(`${appBaseUrl}#/archive`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('archive-catalog-view')).toBeVisible();
    await expect(page.getByTestId('nav-archive')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await page.getByTestId('archive-sort-select').selectOption('hot');
    await page.getByTestId('archive-view-compact').click();
    await expect(
      page.locator('[data-testid^="event-card-"]').first(),
    ).toBeVisible();
    await page.getByTestId('archive-view-grid').click();
    await assertNoHorizontalOverflow(page, 'Archive Catalog Desktop');
    await maybeSaveScreenshot(page, 'prod-05-archive-catalog-desktop.png', false);

    // 2. Biographical guide (#/archive/figures) — adapts to PR-1 (0 figures) and PR-3+ (>0 figures)
    const indexPayload = await page.evaluate(async () => {
      const res = await fetch('data/index.json', { cache: 'no-cache' });
      return res.json();
    });

    await page.goto(`${appBaseUrl}#/archive/figures`, {
      waitUntil: 'networkidle',
    });
    if (indexPayload.stats.totalFigures === 0) {
      await expect(page.getByTestId('figures-empty-state')).toBeVisible();
    } else {
      await expect(page.getByTestId('figures-directory-view')).toBeVisible();
      const maoCard = page.getByTestId('figure-card-mao-zedong');
      if ((await maoCard.count()) > 0) {
        await page.goto(`${appBaseUrl}#/archive/figures/mao-zedong?year=1906`, {
          waitUntil: 'networkidle',
        });
        await expect(page.getByTestId('figure-masthead')).toContainText('毛泽东');
        await expect(page.getByTestId('figure-age-1906')).toContainText('12–13 岁');
      }
    }
    await assertNoHorizontalOverflow(page, 'Figures Desktop');

    // 3. Chronicle guide (#/archive/chronicle -> 1906, stream, 1936 isolation, 1908 span)
    await page.goto(`${appBaseUrl}#/archive/chronicle`, {
      waitUntil: 'networkidle',
    });
    await expect(page).toHaveURL(/#\/archive\/chronicle\/1906/);
    await expect(page.getByTestId('chronicle-year-heading')).toContainText(
      '1906 年',
    );
    await expect(
      page.locator('[data-testid^="chronicle-event-card-"]'),
    ).toHaveCount(3);
    await maybeSaveScreenshot(page, 'prod-06-chronicle-1906-desktop.png', false);

    // Switch to Chronicle Stream mode
    await page.getByTestId('chronicle-view-stream').click();
    await expect(page.getByTestId('chronicle-stream-panel')).toBeVisible();
    await expect(
      page.locator('[data-testid^="chronicle-stream-entry-"]'),
    ).toHaveCount(6);
    await assertNoHorizontalOverflow(page, 'Chronicle 1906 Stream Desktop');

    // 1936 historiography isolation & toggle expand
    await page.goto(`${appBaseUrl}#/archive/chronicle/1936`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-context-notice')).toBeVisible();
    await page.getByTestId('chronicle-context-expand-btn').click();
    await expect(page.getByTestId('chronicle-context-section')).toBeVisible();

    // 1908 pure span auto-expand
    await page.goto(`${appBaseUrl}#/archive/chronicle/1908`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-span-list')).toBeVisible();

    // 4. Deep link to timeline node + highlight + sandbox refutation
    await page.goto(
      `${appBaseUrl}#/event/mao-hunan-famine-gelaohui-1906-1910?tab=timeline&entry=tl-mh06-06`,
      { waitUntil: 'networkidle' },
    );
    await expect(page.getByTestId('chronology-view')).toBeVisible();
    const targetNode = page.getByTestId('timeline-entry-tl-mh06-06');
    await expect(targetNode).toBeVisible();
    await expect(targetNode).toHaveAttribute('data-highlighted', 'true');
    await maybeSaveScreenshot(page, 'prod-07-event-deeplink-desktop.png', false);

    // Trigger most lethal refutation in sandbox
    await page.getByTestId('btn-refute-most-lethal').click();
    await expect(page.getByTestId('sandbox-metrics')).toBeVisible();
    await page.getByTestId('btn-reset-sandbox').click();

    // 5. Mobile 390x844 checks across archive, chronicle, event
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${appBaseUrl}#/archive`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page, 'Archive Catalog Mobile 390');
    await assertNoHeaderOrMetricOverlap(page, 'Archive Catalog Mobile 390');

    await page.goto(`${appBaseUrl}#/archive/chronicle/1906`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-year-heading')).toContainText(
      '1906 年',
    );
    await assertNoHorizontalOverflow(page, 'Chronicle 1906 Mobile 390');
    await maybeSaveScreenshot(page, 'prod-08-chronicle-1906-mobile.png', false);

    await page.goto(`${appBaseUrl}#/event/mao-hunan-famine-gelaohui-1906-1910`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('sandbox-bar')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'EventPage Mobile 390');

    assertNoRuntimeErrors(errors, 'Production Archive, Chronicle & Event');
  });

  test('Missing event links render clean not-found with 0 HTTP 404s and Methodology playground works', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const slug of MISSING_EVENT_SLUGS) {
      await page.goto(`${appBaseUrl}#/event/${slug}`, {
        waitUntil: 'networkidle',
      });
      await expect(page.getByTestId('event-not-found')).toBeVisible();
    }
    await page.getByTestId('back-to-home').click();
    await expect(page.getByTestId('archive-stats')).toBeVisible();

    await page.goto(`${appBaseUrl}#/methodology`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('methodology-page')).toBeVisible();
    const pgConclusion = page.getByTestId('playground-conclusion');
    await page
      .getByRole('button', { name: '演示：推翻必要前提（崩塌）' })
      .click();
    await expect(pgConclusion).toContainText('结论崩塌');
    await page.getByRole('button', { name: '演示：推翻反证（复权）' }).click();
    await expect(pgConclusion).toContainText('去反驳复权');
    await page.getByRole('button', { name: '重置' }).click();
    await assertNoHorizontalOverflow(page, 'Methodology Desktop');

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'Methodology Mobile 390');

    assertNoRuntimeErrors(errors, 'Missing Links & Methodology');
  });
});
