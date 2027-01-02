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
const FICTIONAL_FIXTURE_DIR = path.join(
  REPO_ROOT,
  'tests',
  'fixtures',
  'fictional-events',
  'fictional-chronicle-1042',
);

const LIVE_URL = process.env.FACTWIKI_E2E_URL;
const CUSTOM_PREVIEW_LABEL = '内部审阅通道 · 合成测试批次 B-001（未发布）';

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

function seedSyntheticPreviewEvent(
  eventsRoot: string,
  eventId: string,
  title: string,
  category: string,
): void {
  const dir = path.join(eventsRoot, eventId);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(FICTIONAL_FIXTURE_DIR)) {
    fs.copyFileSync(path.join(FICTIONAL_FIXTURE_DIR, name), path.join(dir, name));
  }
  let eventYaml = fs.readFileSync(path.join(dir, 'event.yaml'), 'utf8');
  eventYaml = eventYaml
    .replace(/^id:\s*.+$/m, `id: ${eventId}`)
    .replace(/^title:\s*.+$/m, `title: ${title}`)
    .replace(/^englishTitle:\s*.+$/m, `englishTitle: Synthetic Preview (${eventId})`)
    .replace(/^category:\s*.+$/m, `category: ${category}`);
  fs.writeFileSync(path.join(dir, 'event.yaml'), eventYaml, 'utf8');
}

async function assertPreviewLayoutIntegrity(
  page: Page,
  label: string,
): Promise<void> {
  const layout = await page.evaluate(() => {
    const banner = document.querySelector('[data-testid="preview-mode-banner"]');
    const nav = document.querySelector('header nav');
    const header = document.querySelector('header');
    const main = document.querySelector('main');
    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;

    const issues: string[] = [];
    if (!banner || !nav || !header || !main) {
      issues.push('missing core layout elements (banner/nav/header/main)');
      return { scrollWidth, innerWidth, issues };
    }

    const bRect = banner.getBoundingClientRect();
    const nRect = nav.getBoundingClientRect();
    const hRect = header.getBoundingClientRect();
    const mRect = main.getBoundingClientRect();

    if (bRect.height <= 0 || bRect.width <= 0) {
      issues.push('preview banner has zero dimension');
    }
    if (bRect.bottom > nRect.top + 1) {
      issues.push(
        `preview banner (${bRect.bottom}) overlaps header nav (${nRect.top})`,
      );
    }
    if (window.scrollY === 0 && hRect.bottom > mRect.top + 1) {
      issues.push(`header (${hRect.bottom}) overlaps main (${mRect.top}) at scrollY=0`);
    }

    const navItems = Array.from(nav.children).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    for (let i = 0; i < navItems.length; i += 1) {
      const a = navItems[i]!.getBoundingClientRect();
      for (let j = i + 1; j < navItems.length; j += 1) {
        const b = navItems[j]!.getBoundingClientRect();
        if (
          a.left < b.right - 1 &&
          a.right > b.left + 1 &&
          a.top < b.bottom - 1 &&
          a.bottom > b.top + 1
        ) {
          issues.push(`header nav[${i}] overlaps nav[${j}]`);
        }
      }
    }

    return { scrollWidth, innerWidth, issues };
  });

  expect(
    layout.scrollWidth,
    `[${label}] horizontal overflow (${layout.scrollWidth} > ${layout.innerWidth})`,
  ).toBeLessThanOrEqual(layout.innerWidth + 1);
  expect(layout.issues, `[${label}] layout overlap issues`).toEqual([]);
}

async function assertZeroPublicRepoLinks(page: Page, label: string): Promise<void> {
  const publicLinks = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href]'))
      .map((a) => a.getAttribute('href') ?? '')
      .filter((href) => /github\.com\/ping-coder\/fact-wiki/i.test(href)),
  );
  expect(
    publicLinks,
    `[${label}] preview mode must have ZERO external links pointing to ping-coder/fact-wiki`,
  ).toEqual([]);
}

test.describe('FactWiki Private Preview Mode QA (VITE_FACTWIKI_PREVIEW=1)', () => {
  test.skip(Boolean(LIVE_URL), 'Preview mode E2E runs against local temporary builds only');

  let tmpRoot = '';
  let defaultServer: StaticServerHandle | null = null;
  let customLabelServer: StaticServerHandle | null = null;

  test.beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'factwiki-preview-e2e-'));
    const syntheticEventsDir = path.join(tmpRoot, 'events');
    const previewManifestPath = path.join(tmpRoot, 'preview-manifest.json');
    const defaultDistDir = path.join(tmpRoot, 'dist-default');
    const customDistDir = path.join(tmpRoot, 'dist-custom');

    seedSyntheticPreviewEvent(
      syntheticEventsDir,
      'synthetic-preview-legal',
      '合成预演条目甲：法制宪政示例',
      'legal_constitutional',
    );
    seedSyntheticPreviewEvent(
      syntheticEventsDir,
      'synthetic-preview-party',
      '合成预演条目乙：党史政党示例',
      'party_history',
    );

    // Empty preview-manifest -> both events are unpublished drafts (isPreviewDraft: true)
    fs.writeFileSync(
      previewManifestPath,
      JSON.stringify({ schemaVersion: '1.0.0', events: [] }, null, 2),
      'utf8',
    );

    // 1. Build preview bundle with default label into /tmp
    execFileSync(VITE_BIN, ['build', '--outDir', defaultDistDir], {
      cwd: WEB_DIR,
      env: {
        ...process.env,
        FACTWIKI_BASE: '/',
        VITE_FACTWIKI_PREVIEW: '1',
      },
      stdio: 'pipe',
    });

    execFileSync(
      TSX_BIN,
      [
        CLI_ENTRY,
        'build',
        '--data-dir',
        syntheticEventsDir,
        '--out-dir',
        path.join(defaultDistDir, 'data'),
        '--preview-manifest',
        previewManifestPath,
      ],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    );

    // 2. Build preview bundle with custom label
    execFileSync(VITE_BIN, ['build', '--outDir', customDistDir], {
      cwd: WEB_DIR,
      env: {
        ...process.env,
        FACTWIKI_BASE: '/',
        VITE_FACTWIKI_PREVIEW: '1',
        VITE_FACTWIKI_PREVIEW_LABEL: CUSTOM_PREVIEW_LABEL,
      },
      stdio: 'pipe',
    });
    fs.cpSync(
      path.join(defaultDistDir, 'data'),
      path.join(customDistDir, 'data'),
      { recursive: true },
    );

    defaultServer = await startStaticServer(defaultDistDir, '/');
    customLabelServer = await startStaticServer(customDistDir, '/');
  });

  test.afterAll(async () => {
    if (defaultServer) {
      await defaultServer.close();
      defaultServer = null;
    }
    if (customLabelServer) {
      await customLabelServer.close();
      customLabelServer = null;
    }
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test('Displays preview banner & PreviewDraftBadge, filters categories in #/archive, neutralizes public-repo links across all routes on desktop & mobile', async ({
    page,
  }) => {
    const collector = attachCollector(page);
    const baseUrl = defaultServer!.url;

    // --- Desktop 1440x900: Home ---
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    const banner = page.getByTestId('preview-mode-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('私有预演模式 · 未发布草稿，仅限内部审阅');
    await expect(page.getByTestId('preview-draft-badge').first()).toBeVisible();
    await assertPreviewLayoutIntegrity(page, 'Preview Home Desktop 1440');
    await assertZeroPublicRepoLinks(page, 'Preview Home Desktop');

    // Clicking neutralized header repo action triggers non-destructive preview notice
    const headerRepoBtn = page.getByTestId('header-repo-link');
    await expect(headerRepoBtn).toHaveAttribute('aria-disabled', 'true');
    await expect(headerRepoBtn).toHaveAttribute('data-preview-disabled', 'true');
    const urlBefore = page.url();
    await headerRepoBtn.click({ force: true });
    await expect(page.getByTestId('preview-action-notice')).toBeVisible();
    expect(page.url()).toBe(urlBefore);
    await assertPreviewLayoutIntegrity(page, 'Preview Home Desktop Notice Open');

    // --- Desktop 1440x900: Archive Catalog (#/archive) category filters & PreviewDraftBadge ---
    await page.goto(`${baseUrl}#/archive`, { waitUntil: 'networkidle' });
    await assertPreviewLayoutIntegrity(page, 'Preview Archive Catalog Desktop');
    await assertZeroPublicRepoLinks(page, 'Preview Archive Catalog Desktop');
    await expect(
      page.getByTestId('event-card-synthetic-preview-legal'),
    ).toContainText('法制宪政');
    await expect(
      page.getByTestId('event-card-synthetic-preview-party'),
    ).toContainText('党史政党');
    await expect(page.getByTestId('preview-draft-badge').first()).toBeVisible();

    await page.getByRole('button', { name: '党史政党' }).click();
    await expect(
      page.getByTestId('event-card-synthetic-preview-party'),
    ).toBeVisible();
    await expect(
      page.getByTestId('event-card-synthetic-preview-legal'),
    ).toHaveCount(0);
    await page.getByRole('button', { name: '全部分类' }).click();
    await expect(
      page.getByTestId('event-card-synthetic-preview-legal'),
    ).toBeVisible();

    // --- Desktop 1440x900: Figures & Chronicle under preview mode ---
    await page.goto(`${baseUrl}#/archive/figures`, { waitUntil: 'networkidle' });
    await assertZeroPublicRepoLinks(page, 'Preview Figures Desktop');
    await assertPreviewLayoutIntegrity(page, 'Preview Figures Desktop');

    await page.goto(`${baseUrl}#/archive/chronicle`, {
      waitUntil: 'networkidle',
    });
    await assertZeroPublicRepoLinks(page, 'Preview Chronicle Desktop');
    await assertPreviewLayoutIntegrity(page, 'Preview Chronicle Desktop');

    // Verify Chronicle sticky left rail stays below header + preview banner when scrolled
    await page.evaluate(() => window.scrollTo(0, 320));
    await page.waitForTimeout(150);
    const railMetrics = await page.evaluate(() => {
      const headerRect = document.querySelector('header')!.getBoundingClientRect();
      const railRect = document
        .querySelector('[data-testid="chronicle-year-axis"]')!
        .getBoundingClientRect();
      return { headerBottom: headerRect.bottom, railTop: railRect.top };
    });
    expect(railMetrics.railTop).toBeGreaterThanOrEqual(
      railMetrics.headerBottom - 2,
    );

    // --- Desktop 1440x900: EventPage + SandboxBar + EvidenceDossier + NodeInspectorDrawer ---
    await page.goto(`${baseUrl}#/event/synthetic-preview-legal`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('sandbox-bar')).toBeVisible();
    await assertZeroPublicRepoLinks(page, 'Preview EventPage Desktop');
    await assertPreviewLayoutIntegrity(page, 'Preview EventPage Desktop 1440');

    const prBtn = page.getByTestId('link-github-pr');
    await expect(prBtn).toHaveAttribute('aria-disabled', 'true');
    await expect(prBtn).toHaveAttribute('data-preview-disabled', 'true');
    await prBtn.click({ force: true });
    await expect(page.getByTestId('preview-action-notice')).toContainText('PR');

    await page.evaluate(() => window.scrollTo(0, 480));
    await page.waitForTimeout(150);
    const stickyMetrics = await page.evaluate(() => {
      const headerRect = document.querySelector('header')!.getBoundingClientRect();
      const sbRect = document
        .querySelector('[data-testid="sandbox-bar"]')!
        .getBoundingClientRect();
      return { headerBottom: headerRect.bottom, sbTop: sbRect.top };
    });
    expect(stickyMetrics.sbTop).toBeGreaterThanOrEqual(
      stickyMetrics.headerBottom - 2,
    );

    await page.getByTestId('tab-evidence').click();
    await expect(page.getByTestId('evidence-dossier-view')).toBeVisible();
    await assertZeroPublicRepoLinks(page, 'Preview EvidenceDossier Desktop');
    await expect(
      page.getByTestId('link-challenge-ev-fictional-foundry-seal'),
    ).toHaveAttribute('data-preview-disabled', 'true');

    await page
      .getByTestId('evidence-card-ev-fictional-foundry-seal')
      .locator('h3 button')
      .click();
    await expect(page.getByTestId('node-inspector-drawer')).toBeVisible();
    await assertZeroPublicRepoLinks(page, 'Preview NodeInspectorDrawer');
    await expect(page.getByTestId('inspector-link-challenge')).toHaveAttribute(
      'data-preview-disabled',
      'true',
    );
    await page.getByTestId('close-inspector').click();

    // --- Desktop 1440x900: MethodologyPage ---
    await page.goto(`${baseUrl}#/methodology`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('methodology-page')).toBeVisible();
    await assertZeroPublicRepoLinks(page, 'Preview Methodology Desktop');
    await expect(page.getByTestId('methodology-repo-link')).toHaveAttribute(
      'data-preview-disabled',
      'true',
    );
    await assertPreviewLayoutIntegrity(page, 'Preview Methodology Desktop 1440');

    // --- Mobile 390x844 ---
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of [
      '',
      '#/archive',
      '#/archive/chronicle',
      '#/event/synthetic-preview-legal',
      '#/methodology',
    ]) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      await expect(banner).toBeVisible();
      await assertPreviewLayoutIntegrity(page, `Preview Mobile 390 ${route || '/'}`);
      await assertZeroPublicRepoLinks(page, `Preview Mobile 390 ${route || '/'}`);
    }

    assertCleanRuntime(collector, 'Preview Mode Default Label');
  });

  test('Honors custom VITE_FACTWIKI_PREVIEW_LABEL cleanly across desktop & mobile', async ({
    page,
  }) => {
    const collector = attachCollector(page);
    const baseUrl = customLabelServer!.url;

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('preview-mode-banner')).toContainText(
      CUSTOM_PREVIEW_LABEL,
    );
    await assertPreviewLayoutIntegrity(page, 'Preview Custom Label Desktop 1440');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('preview-mode-banner')).toContainText(
      CUSTOM_PREVIEW_LABEL,
    );
    await assertPreviewLayoutIntegrity(page, 'Preview Custom Label Mobile 390');

    assertCleanRuntime(collector, 'Preview Mode Custom Label');
  });
});
