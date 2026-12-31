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

let serverHandle: StaticServerHandle | null = null;
let appBaseUrl = '';

interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  failedResponses: string[];
  failedRequests: string[];
}

function attachErrorCollector(page: Page): ErrorCollector {
  const collector: ErrorCollector = {
    consoleErrors: [],
    pageErrors: [],
    failedResponses: [],
    failedRequests: [],
  };
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      collector.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    collector.pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      collector.failedResponses.push(`${res.status()} ${res.url()}`);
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
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `[${label}] horizontal overflow detected (${metrics.scrollWidth} > ${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function maybeSaveScreenshot(page: Page, filename: string, fullPage = false): Promise<void> {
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

test.describe('FactWiki E2E & Visual QA', () => {
  test('Home archive loads all 4 events, live metrics, search, and era/category filters cleanly', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(appBaseUrl, { waitUntil: 'networkidle' });

    // Archive-wide metrics strip
    const stats = page.getByTestId('archive-stats');
    await expect(stats).toBeVisible();
    await expect(stats).toContainText('4');
    await expect(stats).toContainText('56');
    await expect(stats).toContainText('16');
    await expect(stats).toContainText('21');

    // All 4 event cards rendered
    const grid = page.getByTestId('events-grid');
    await expect(grid).toBeVisible();
    const cards = grid.locator('[data-testid^="event-card-"]');
    await expect(cards).toHaveCount(4);
    await expect(grid).toContainText('玄武门之变');
    await expect(grid).toContainText('长平之战');
    await expect(grid).toContainText('古巴导弹危机');
    await expect(grid).toContainText('庞贝古城毁灭');

    await assertNoHorizontalOverflow(page, 'Home Desktop Light');
    await maybeSaveScreenshot(page, 'qa-01-home-desktop-light.png', false);

    // Search filters live
    const searchInput = page.getByTestId('home-search-input');
    await searchInput.fill('庞贝');
    await expect(cards).toHaveCount(1);
    await expect(grid).toContainText('庞贝古城毁灭');

    await searchInput.fill('不存在的历史事件xyz');
    await expect(page.getByText('未找到匹配的历史事件档案')).toBeVisible();
    await page.getByRole('button', { name: '清空全部筛选条件' }).click();
    await expect(cards).toHaveCount(4);

    // Era filter pills map accurately (ancient=先秦上古 -> Changping, classical=古典时代 -> Pompeii, imperial=帝制时期 -> Xuanwu)
    await page.getByRole('button', { name: '先秦上古' }).click();
    await expect(cards).toHaveCount(1);
    await expect(grid).toContainText('长平之战');

    await page.getByRole('button', { name: '古典时代' }).click();
    await expect(cards).toHaveCount(1);
    await expect(grid).toContainText('庞贝古城毁灭');

    await page.getByRole('button', { name: '帝制时期' }).click();
    await expect(cards).toHaveCount(1);
    await expect(grid).toContainText('玄武门之变');
    await page.getByRole('button', { name: '全部时代' }).click();
    await expect(cards).toHaveCount(4);

    assertNoRuntimeErrors(errors, 'Home Archive');
  });

  test('Pompeii 79 CE: refuting 2018 charcoal graffito collapses Oct 24 conclusion, updates Chronology & Perspectives, and refuting Mediceus Aug 24 reinstates conclusion', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appBaseUrl}#/event/vesuvius-pompeii-79ce`, {
      waitUntil: 'networkidle',
    });

    await expect(page.getByTestId('conclusions-dashboard')).toBeVisible();
    await expect(page.getByTestId('sandbox-bar')).toContainText('原始史实基准状态');

    // Baseline check for Oct 24 conclusion & Aug 24 refutation conclusion
    const oct24Card = page.getByTestId('conclusion-card-cl-oct24-best-hypothesis');
    const notAug24Card = page.getByTestId('conclusion-card-cl-not-august-24');
    await expect(oct24Card).toContainText('存在争议');
    await expect(oct24Card).toContainText('47.5%');
    await expect(notAug24Card).toContainText('56.1%');

    // Verify GitHub PR deep-link points strictly to this event's YAML folder
    const prLink = page.getByTestId('link-github-pr');
    await expect(prLink).toHaveAttribute(
      'href',
      'https://github.com/ping-coder/fact-wiki/tree/main/data/events/vesuvius-pompeii-79ce',
    );

    // Switch to Evidence Dossier & refute the 2018 charcoal graffito
    await page.getByTestId('tab-evidence').click();
    await expect(page.getByTestId('evidence-dossier-view')).toBeVisible();
    const charcoalToggle = page.getByTestId('refute-toggle-ev-charcoal-xvi-k-nov');
    await expect(charcoalToggle).toHaveAttribute('aria-checked', 'false');
    await charcoalToggle.click();
    await expect(charcoalToggle).toHaveAttribute('aria-checked', 'true');

    // Sandbox bar immediately reflects collapse & delta
    const sandboxMetrics = page.getByTestId('sandbox-metrics');
    await expect(sandboxMetrics).toBeVisible();
    await expect(sandboxMetrics).toContainText('崩塌 1');
    await expect(sandboxMetrics).toContainText('波及 3 项结论');
    await expect(sandboxMetrics).toContainText('-45.8%');

    // Conclusions dashboard visibly shows collapsed state, broken requires alert, and trace
    await page.getByTestId('tab-conclusions').click();
    await expect(oct24Card).toContainText('结论崩塌');
    await expect(oct24Card).toContainText('1.7%');
    await expect(page.getByTestId('conclusion-delta-cl-oct24-best-hypothesis')).toContainText('-45.8%');
    await expect(page.getByTestId('broken-requires-cl-oct24-best-hypothesis')).toBeVisible();
    await expect(page.getByTestId('propagation-trace-cl-oct24-best-hypothesis')).toBeVisible();

    // Chronology tab visibly flags compromised timeline entries
    await page.getByTestId('tab-timeline').click();
    await expect(page.getByTestId('chronology-view')).toContainText('条时间轴节点史实支撑受损');
    await expect(page.getByTestId('timeline-entry-tl-04')).toContainText('条支撑论据已推翻');

    // Perspectives tab shows live school viability drop
    await page.getByTestId('tab-perspectives').click();
    await expect(page.getByTestId('perspectives-view')).toBeVisible();
    await expect(page.getByTestId('perspective-card-persp-autumn-consensus')).toContainText('已推翻 1');

    // Reset sandbox cleanly restores baseline
    await page.getByTestId('btn-reset-sandbox').click();
    await expect(page.getByTestId('sandbox-bar')).toContainText('原始史实基准状态');
    await page.getByTestId('tab-conclusions').click();
    await expect(oct24Card).toContainText('存在争议');
    await expect(oct24Card).toContainText('47.5%');
    await expect(page.getByTestId('broken-requires-cl-oct24-best-hypothesis')).toHaveCount(0);

    // Defeater Reinstatement test: refute Mediceus 47.36 (Aug 24 defeater)
    await page.getByTestId('tab-evidence').click();
    await page.getByTestId('refute-toggle-ev-mediceus-aug24').click();
    await expect(page.getByTestId('sandbox-metrics')).toContainText('反转/复权');
    await page.getByTestId('tab-conclusions').click();
    await expect(notAug24Card).toContainText('高度可能');
    await expect(notAug24Card).toContainText('65.2%');
    await expect(page.getByTestId('conclusion-delta-cl-not-august-24')).toContainText('去反驳复权');
    await expect(page.getByTestId('conclusion-delta-cl-not-august-24')).toContainText('+9.1%');

    // Reset cleanly
    await page.getByTestId('btn-reset-sandbox').click();
    await expect(notAug24Card).toContainText('56.1%');

    assertNoRuntimeErrors(errors, 'Pompeii Epistemic Flow');
  });

  test('Xuanwu Gate 626 CE: Interactive SVG DAG baseline -> live click-to-refute requires collapse -> Dark theme -> Mobile viewport', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appBaseUrl}#/event/xuanwu-gate-626`, {
      waitUntil: 'networkidle',
    });

    // Switch to SVG DAG baseline
    await page.getByTestId('tab-graph').click();
    const dagSvg = page.getByTestId('dag-svg');
    await expect(dagSvg).toBeVisible();

    // All 24 nodes (14 evidence + 6 sub_claims + 4 conclusions) rendered
    const dagNodes = dagSvg.locator('[data-dag-node="true"]');
    await expect(dagNodes).toHaveCount(24);
    await expect(page.getByTestId('dag-node-cl-winner-narrative-bias')).toContainText('76.0%');
    await dagSvg.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page, 'Xuanwu DAG Desktop Baseline');
    await maybeSaveScreenshot(page, 'qa-02-xuanwu-dag-baseline-light.png', false);

    // Click requires premise `ev-taizong-qijuzhu` right inside SVG DAG
    await page.getByTestId('dag-node-ev-taizong-qijuzhu').click();
    const drawer = page.getByTestId('node-inspector-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('可证伪条件');
    await expect(drawer).toContainText('昔周公诛管、蔡以安周');

    // Refute it inside the Node Inspector Drawer
    await page.getByTestId('inspector-btn-refute').click();
    await page.getByTestId('close-inspector').click();
    await expect(drawer).toHaveCount(0);

    // Verify LIVE collapse right inside the SVG DAG AND Sandbox Bar!
    await expect(page.getByTestId('sandbox-metrics')).toContainText('崩塌 1');
    await expect(page.getByTestId('sandbox-metrics')).toContainText('-68.2%');
    await expect(page.getByTestId('dag-node-cl-winner-narrative-bias')).toContainText('结论崩塌');
    await expect(page.getByTestId('dag-node-cl-winner-narrative-bias')).toContainText('7.8%');
    await expect(page.getByTestId('dag-node-cl-winner-narrative-bias')).toContainText('-68.2%');

    // Regression check: zero overlap between SVG node title text and live delta pill
    const svgOverlaps = await page.evaluate(() => {
      const overlaps: string[] = [];
      const nodes = Array.from(document.querySelectorAll('[data-dag-node="true"]'));
      for (const g of nodes) {
        const nodeId = g.getAttribute('data-testid') ?? '';
        const pillGroup = g.querySelector('[data-testid^="dag-delta-pill-"]') ?? g.querySelector('g');
        if (!pillGroup) continue;
        const pillRect = pillGroup.getBoundingClientRect();
        const directTexts = Array.from(g.children).filter(
          (el): el is SVGTextElement => el.tagName.toLowerCase() === 'text',
        );
        for (const txt of directTexts) {
          const r = txt.getBoundingClientRect();
          const xOverlap = r.left < pillRect.right - 1 && r.right > pillRect.left + 1;
          const yOverlap = r.top < pillRect.bottom - 1 && r.bottom > pillRect.top + 1;
          if (xOverlap && yOverlap) {
            overlaps.push(`${nodeId}: "${txt.textContent}" overlaps delta pill`);
          }
        }
      }
      return overlaps;
    });
    expect(svgOverlaps, 'SVG DAG title text must not overlap live delta pills').toEqual([]);

    await dagSvg.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await maybeSaveScreenshot(page, 'qa-03-xuanwu-dag-refuted-collapse-light.png', false);

    // Also inspect Conclusions Dashboard AFTER refutation in Dark Archival Theme
    await page.getByTestId('tab-conclusions').click();
    const winnerCard = page.getByTestId('conclusion-card-cl-winner-narrative-bias');
    await expect(winnerCard).toContainText('结论崩塌');
    await expect(winnerCard).toContainText('7.8%');
    const brokenBanner = page.getByTestId('broken-requires-cl-winner-narrative-bias');
    await expect(brokenBanner).toBeVisible();
    await expect(brokenBanner).not.toContainText('`');

    // Toggle Dark Theme & wait for CSS color transitions to settle cleanly
    const bgBefore = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.waitForTimeout(450);
    const bgAfter = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(bgAfter).not.toBe(bgBefore);
    await winnerCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'Xuanwu Conclusions Dark');
    await maybeSaveScreenshot(page, 'qa-04-xuanwu-conclusions-refuted-dark.png', false);

    // Reset back to Light theme, verify Reset button works
    await page.getByTestId('btn-reset-sandbox').click();
    await expect(winnerCard).toContainText('高度可能');
    await expect(winnerCard).toContainText('76.0%');
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    // Mobile viewport (390x844) visual & overflow check across Home + Event tabs
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('btn-refute-most-lethal').click();
    await expect(page.getByTestId('sandbox-metrics')).toContainText('崩塌');
    await assertNoHorizontalOverflow(page, 'Xuanwu Conclusions Mobile 390');
    await maybeSaveScreenshot(page, 'qa-05-mobile-xuanwu-refuted.png', false);

    for (const tabKey of ['graph', 'timeline', 'perspectives', 'evidence'] as const) {
      await page.getByTestId(`tab-${tabKey}`).click();
      await assertNoHorizontalOverflow(page, `Xuanwu Tab ${tabKey} Mobile 390`);
    }

    assertNoRuntimeErrors(errors, 'Xuanwu DAG + Dark + Mobile');
  });

  test('Changping 260 BCE, Cuban Missile Crisis 1962, and Methodology live playground all work cleanly', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Changping Battle 260 BCE: one-click most lethal refutation
    await page.goto(`${appBaseUrl}#/event/changping-battle-260bce`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('conclusions-dashboard')).toContainText('长平之战');
    await page.getByTestId('btn-refute-most-lethal').click();
    await expect(page.getByTestId('sandbox-metrics')).toContainText('崩塌 1');
    await page.getByTestId('btn-reset-sandbox').click();
    await expect(page.getByTestId('sandbox-bar')).toContainText('原始史实基准状态');

    // 2. Cuban Missile Crisis 1962: one-click most lethal refutation
    await page.goto(`${appBaseUrl}#/event/cuban-missile-crisis-1962`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('conclusions-dashboard')).toContainText('古巴导弹危机');
    await page.getByTestId('btn-refute-most-lethal').click();
    await expect(page.getByTestId('sandbox-metrics')).toContainText('崩塌 1');
    await page.getByTestId('btn-reset-sandbox').click();
    await expect(page.getByTestId('sandbox-bar')).toContainText('原始史实基准状态');

    // 3. Methodology Page & Live TMS Playground
    await page.goto(`${appBaseUrl}#/methodology`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('methodology-page')).toBeVisible();
    await expect(page.getByTestId('methodology-page')).not.toContainText('`factwiki validate`');
    const pgConclusion = page.getByTestId('playground-conclusion');
    await expect(pgConclusion).toBeVisible();

    await page.getByRole('button', { name: '演示：推翻必要前提（崩塌）' }).click();
    await expect(pgConclusion).toContainText('结论崩塌');
    await expect(pgConclusion).toContainText('上游必要前提断裂触发多米诺崩塌');

    await page.getByRole('button', { name: '演示：推翻反证（复权）' }).click();
    await expect(pgConclusion).toContainText('去反驳复权');

    await assertNoHorizontalOverflow(page, 'Methodology Desktop');

    // Check Mobile Home overflow too
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(appBaseUrl, { waitUntil: 'networkidle' });
    await expect(
      page.getByTestId('events-grid').locator('[data-testid^="event-card-"]'),
    ).toHaveCount(4);
    await assertNoHorizontalOverflow(page, 'Home Mobile 390');

    assertNoRuntimeErrors(errors, 'Changping + Cuba + Methodology + Mobile Home');
  });
});
