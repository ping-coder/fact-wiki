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

interface SyntheticEventSpec {
  id: string;
  title: string;
  startYear: number;
  endYear?: number;
  era: 'ancient' | 'classical' | 'imperial' | 'early_modern' | 'modern' | 'contemporary';
  category: string;
  figures?: Array<{
    id: string;
    name: string;
    role: 'protagonist' | 'key_participant' | 'mentioned';
    roleLabel?: string;
  }>;
  timelineEntries: Array<{
    id: string;
    dateDisplay: string;
    sortKey: string;
    title: string;
    summary: string;
    phase: string;
    scope?: 'core' | 'context' | 'historiography';
    year?: number;
    figureIds?: string[];
  }>;
}

function seedSyntheticEvent(eventsRoot: string, spec: SyntheticEventSpec): void {
  const dir = path.join(eventsRoot, spec.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(FICTIONAL_FIXTURE_DIR)) {
    fs.copyFileSync(
      path.join(FICTIONAL_FIXTURE_DIR, name),
      path.join(dir, name),
    );
  }

  const dateDisplay =
    spec.startYear < 0
      ? `公元前 ${Math.abs(spec.startYear)} 年`
      : spec.endYear && spec.endYear !== spec.startYear
        ? `${spec.startYear}—${spec.endYear} 年`
        : `${spec.startYear} 年`;

  const eventPayload: Record<string, unknown> = {
    id: spec.id,
    title: spec.title,
    subtitle: `用于隔离 E2E 回归验证的合成事件副标题（${spec.id}）`,
    englishTitle: `Synthetic Event (${spec.id})`,
    dateDisplay,
    startYear: spec.startYear,
    ...(spec.endYear !== undefined ? { endYear: spec.endYear } : {}),
    era: spec.era,
    region: '合成测试区域',
    category: spec.category,
    summary:
      '本条目系隔离合成 E2E 测试样本，专门用于验证纪传体、编年体、公元前年份、跨年折叠与深链定位功能。',
    coreQuestion: '本合成测试事件用于验证档案库多维导读与反事实推翻链路是否完整无误？',
    tags: ['合成E2E', spec.id],
    ...(spec.figures ? { figures: spec.figures } : {}),
    lastUpdated: '2027-01-01',
  };
  fs.writeFileSync(
    path.join(dir, 'event.yaml'),
    JSON.stringify(eventPayload, null, 2) + '\n',
    'utf8',
  );

  const timelinePayload = {
    timeline: spec.timelineEntries.map((tl) => ({
      id: tl.id,
      dateDisplay: tl.dateDisplay,
      sortKey: tl.sortKey,
      title: tl.title,
      summary: tl.summary,
      phase: tl.phase,
      ...(tl.scope ? { scope: tl.scope } : {}),
      ...(tl.year !== undefined ? { year: tl.year } : {}),
      ...(tl.figureIds ? { figureIds: tl.figureIds } : {}),
      evidenceIds: ['ev-fictional-foundry-seal'],
      claimIds: ['cl-fictional-bell-1042'],
    })),
  };
  fs.writeFileSync(
    path.join(dir, 'timeline.yaml'),
    JSON.stringify(timelinePayload, null, 2) + '\n',
    'utf8',
  );
}

test.describe('FactWiki Populated Multi-Scenario Archive E2E (Synthetic Isolated Fixtures)', () => {
  test.skip(Boolean(LIVE_URL), 'Synthetic multi-scenario E2E runs locally only');

  let tmpRoot = '';
  let serverN4: StaticServerHandle | null = null;
  let serverN8: StaticServerHandle | null = null;

  test.beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'factwiki-pop-e2e-'));
    const baseDist = path.join(tmpRoot, 'base-dist');
    const distN4 = path.join(tmpRoot, 'dist-n4');
    const distN8 = path.join(tmpRoot, 'dist-n8');

    execFileSync(VITE_BIN, ['build', '--outDir', baseDist], {
      cwd: WEB_DIR,
      env: { ...process.env, FACTWIKI_BASE: '/' },
      stdio: 'pipe',
    });

    // --- Scenario A: N=4 with rich figures (>12 years collapse), BCE -260, 1908 pure span, 1936/2006 historiography ---
    const dirN4Root = path.join(tmpRoot, 'corpus-n4');
    const dirN4Events = path.join(dirN4Root, 'events');
    fs.mkdirSync(dirN4Events, { recursive: true });

    // Generate 14 distinct years for fig-protagonist to trigger >12-year axis folding
    const manyYearNodes = Array.from({ length: 14 }, (_, i) => {
      const y = 1893 + i;
      return {
        id: `tl-many-${y}`,
        dateDisplay: `${y} 年春`,
        sortKey: `${y}-03-01-01`,
        title: `编年节点 ${y}`,
        summary: `记录 ${y} 年该传主的重要史实轨迹节点。`,
        phase: '生平演进',
        scope: 'core' as const,
      };
    });

    seedSyntheticEvent(dirN4Events, {
      id: 'syn-many-years-1893-1906',
      title: '合成长程传记档案（1893—1906）',
      startYear: 1893,
      endYear: 1906,
      era: 'modern',
      category: 'biographical_milestone',
      figures: [
        { id: 'fig-lead', name: '林子渊', role: 'protagonist', roleLabel: '传主' },
        { id: 'fig-peer', name: '陈伯衡', role: 'key_participant', roleLabel: '同窗' },
        { id: 'fig-interviewer', name: '西蒙记者', role: 'mentioned', roleLabel: '口述记录者' },
      ],
      timelineEntries: [
        ...manyYearNodes,
        {
          id: 'tl-hist-1936',
          dateDisplay: '1936 年 7 月（口述访谈）',
          sortKey: '1936-07-01-01',
          title: '1936 年口述史料定型',
          summary: '后世口述访谈形成，应被归类为 historiography 并默认隔离。',
          phase: '史料生成',
          scope: 'historiography',
          figureIds: ['fig-lead', 'fig-interviewer'],
        },
        {
          id: 'tl-heritage-2006',
          dateDisplay: '2006 年 5 月（文保登录）',
          sortKey: '2006-05-25-01',
          title: '2006 年旧居文保登录',
          summary: '当代文物保护登录节点，应默认隔离。',
          phase: '遗产与边界',
          scope: 'historiography',
        },
      ],
    });

    seedSyntheticEvent(dirN4Events, {
      id: 'syn-span-1906-1910',
      title: '合成跨年危机档案（1906—1910，含1908纯跨年）',
      startYear: 1906,
      endYear: 1910,
      era: 'modern',
      category: 'social_history',
      figures: [
        { id: 'fig-lead', name: '林子渊', role: 'protagonist' },
        { id: 'fig-peer', name: '陈伯衡', role: 'key_participant' },
      ],
      timelineEntries: [
        {
          id: 'tl-span-1906',
          dateDisplay: '1906 年 12 月 4 日',
          sortKey: '1906-12-04-01',
          title: '1906 年冬并发事件节点',
          summary: '用于验证同年多事件在编年体按事件分组与通鉴编年流中的并列呈现。',
          phase: '危机爆发',
          scope: 'core',
        },
        {
          id: 'tl-span-1910',
          dateDisplay: '1910 年 4 月 13 日',
          sortKey: '1910-04-13-01',
          title: '1910 年高潮节点',
          summary: '跨年档案终点节点（1908年故意留空以验证纯跨年自动展开）。',
          phase: '高潮节点',
          scope: 'core',
        },
      ],
    });

    seedSyntheticEvent(dirN4Events, {
      id: 'syn-bce-changping-260',
      title: '合成先秦战役档案（公元前260年）',
      startYear: -260,
      endYear: -260,
      era: 'ancient',
      category: 'military_campaign',
      figures: [
        { id: 'fig-ancient', name: '白昭将军', role: 'protagonist', roleLabel: '主将' },
      ],
      timelineEntries: [
        {
          id: 'tl-bce-early',
          dateDisplay: '公元前 500 年春（前史背景）',
          sortKey: '-0500-03-01-01',
          title: '公元前 500 年制度前史',
          summary: '验证公元前负年份排序 -500 必须排在 -260 之前。',
          phase: '前置背景',
          scope: 'context',
        },
        {
          id: 'tl-bce-april',
          dateDisplay: '公元前 260 年 4 月',
          sortKey: '-0260-04-01-01',
          title: '公元前 260 年春季对峙',
          summary: '先秦战事春季节点。',
          phase: '相持阶段',
          scope: 'core',
        },
        {
          id: 'tl-bce-sept',
          dateDisplay: '公元前 260 年 9 月',
          sortKey: '-0260-09-01-01',
          title: '公元前 260 年秋季决战',
          summary: '先秦战事秋季决战节点。',
          phase: '决战阶段',
          scope: 'core',
        },
      ],
    });

    seedSyntheticEvent(dirN4Events, {
      id: 'syn-fourth-1906',
      title: '合成第四档案（1906年同期）',
      startYear: 1906,
      endYear: 1906,
      era: 'modern',
      category: 'ideological_cultural',
      figures: [
        { id: 'fig-lead', name: '林子渊', role: 'key_participant' },
      ],
      timelineEntries: [
        {
          id: 'tl-fourth-1906',
          dateDisplay: '1906 年 8 月',
          sortKey: '1906-08-15-01',
          title: '1906 年夏思想辩论',
          summary: '同期思想辩论节点，用于验证 1906 年月日编年流排序。',
          phase: '思想论争',
          scope: 'core',
        },
      ],
    });

    fs.writeFileSync(
      path.join(dirN4Root, 'figures.yaml'),
      JSON.stringify(
        {
          schemaVersion: '1.0.0',
          figures: [
            {
              id: 'fig-lead',
              name: '林子渊',
              aliases: ['字清远', '号山民'],
              birthYear: 1893,
              deathYear: 1976,
              birthDisplay: '1893年12月26日',
              deathDisplay: '1976年9月9日',
              era: 'modern',
              domains: ['思想文化', '社会史'],
              briefBio:
                '合成测试主传人物，用于验证纪传体周岁、人生阶段与 >12 年左轴自动折叠。',
              lifeStages: [
                { label: '童年时期', startYear: 1893, endYear: 1900 },
                { label: '青年时期', startYear: 1901, endYear: 1910 },
              ],
            },
            {
              id: 'fig-peer',
              name: '陈伯衡',
              birthYear: 1891,
              era: 'modern',
              domains: ['社会史'],
              briefBio: '合成测试关键当事方。',
            },
          ],
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );

    fs.cpSync(baseDist, distN4, { recursive: true });
    execFileSync(
      TSX_BIN,
      [
        CLI_ENTRY,
        'build',
        '--data-dir',
        dirN4Events,
        '--out-dir',
        path.join(distN4, 'data'),
        '--generated-at',
        '2027-01-02T04:00:00.000Z',
      ],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    );

    // --- Scenario B: N=8 with curation.yaml featured pin ---
    const dirN8Root = path.join(tmpRoot, 'corpus-n8');
    const dirN8Events = path.join(dirN8Root, 'events');
    fs.mkdirSync(dirN8Events, { recursive: true });

    for (let i = 1; i <= 8; i += 1) {
      const y = 1900 + i;
      seedSyntheticEvent(dirN8Events, {
        id: `syn-batch-event-0${i}`,
        title: `合成大库条目 #${i}（${y}年）`,
        startYear: y,
        era: 'modern',
        category: i % 2 === 0 ? 'institutional_change' : 'social_history',
        timelineEntries: [
          {
            id: `tl-b0${i}-1`,
            dateDisplay: `${y} 年 6 月`,
            sortKey: `${y}-06-01-01`,
            title: `条目 #${i} 核心节点`,
            summary: `合成大库第 ${i} 条档案的核心史实节点。`,
            phase: '核心史实',
            scope: 'core',
          },
        ],
      });
    }
    fs.writeFileSync(
      path.join(dirN8Root, 'curation.yaml'),
      JSON.stringify(
        {
          schemaVersion: '1.0.0',
          featuredEventIds: ['syn-batch-event-07'],
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );

    fs.cpSync(baseDist, distN8, { recursive: true });
    execFileSync(
      TSX_BIN,
      [
        CLI_ENTRY,
        'build',
        '--data-dir',
        dirN8Events,
        '--out-dir',
        path.join(distN8, 'data'),
        '--generated-at',
        '2027-01-02T04:00:00.000Z',
      ],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    );

    serverN4 = await startStaticServer(distN4, '/');
    serverN8 = await startStaticServer(distN8, '/');
  });

  test.afterAll(async () => {
    if (serverN4) await serverN4.close();
    if (serverN8) await serverN8.close();
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test('N=4 synthetic: deduplicated showcase, biography >12-year collapse, BCE -260 normalization, 1936/2006 isolation, 1908 pure span, deep links & fault tolerance', async ({
    page,
  }) => {
    const c = attachCollector(page);
    const baseUrl = serverN4!.url;
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Home 2+2 deduplicated split
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    const hotCards = await page
      .getByTestId('home-hot-section')
      .locator('[data-testid^="event-card-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    const latestCards = await page
      .getByTestId('home-latest-section')
      .locator('[data-testid^="event-card-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(hotCards).toHaveLength(2);
    expect(latestCards).toHaveLength(2);
    expect(new Set([...hotCards, ...latestCards]).size).toBe(4);

    // 2. Biography directory tiered display & alias search
    await page.goto(`${baseUrl}#/archive/figures`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('figures-protagonist-section')).toBeVisible();
    await expect(page.getByTestId('figures-related-section')).toBeVisible();
    await page.getByTestId('figures-search-input').fill('清远');
    await expect(page.getByTestId('figure-card-fig-lead')).toBeVisible();
    await expect(page.getByTestId('figure-card-fig-peer')).toHaveCount(0);

    // 3. Figure Detail: age calculation, >12-year collapse, single <-> full-bio mode
    await page.goto(`${baseUrl}#/archive/figures/fig-lead?year=1906`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('figure-masthead')).toContainText('林子渊');
    await expect(page.getByTestId('figure-age-1906')).toContainText('12–13 岁');
    // >12 years triggers auto-collapsed axis with expand-all toggle
    const toggleAll = page.getByTestId('figure-axis-toggle-all');
    await expect(toggleAll).toBeVisible();
    await expect(toggleAll).toContainText('展开全部');
    await toggleAll.click();
    await expect(toggleAll).toContainText('折叠全部');
    // Switch to full biography continuous mode
    await page.getByTestId('figure-mode-all').click();
    await expect(page.getByTestId('figure-year-section-1893')).toBeVisible();
    await expect(page.getByTestId('figure-year-section-1906')).toBeVisible();

    // Unknown figure ID renders graceful not-found (0 HTTP 404)
    await page.goto(`${baseUrl}#/archive/figures/unknown-figure-xyz`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('figure-not-found')).toBeVisible();

    // 4. Chronicle: BCE alias normalization (260bce -> -260) & chronological stream order
    await page.goto(`${baseUrl}#/archive/chronicle/260bce`, {
      waitUntil: 'networkidle',
    });
    await expect(page).toHaveURL(/#\/archive\/chronicle\/-260$/);
    await expect(page.getByTestId('chronicle-year-heading')).toContainText(
      '公元前 260 年',
    );
    await page.getByTestId('chronicle-view-stream').click();
    await expect(page.getByTestId('chronicle-stream-panel')).toBeVisible();
    await expect(
      page.locator('[data-testid^="chronicle-stream-entry-"]'),
    ).toHaveCount(2);
    const bceStreamIds = await page
      .locator('[data-testid^="chronicle-stream-entry-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(bceStreamIds).toEqual([
      'chronicle-stream-entry-tl-bce-april',
      'chronicle-stream-entry-tl-bce-sept',
    ]);

    // 5. Chronicle: 1936 & 2006 historiography isolation + expand toggle
    await page.goto(`${baseUrl}#/archive/chronicle/1936`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-context-notice')).toBeVisible();
    await expect(page.getByTestId('chronicle-context-entry-tl-hist-1936')).toHaveCount(0);
    await page.getByTestId('chronicle-context-expand-btn').click();
    await expect(page.getByTestId('chronicle-context-entry-tl-hist-1936')).toBeVisible();

    await page.goto(`${baseUrl}#/archive/chronicle/2006`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-context-notice')).toBeVisible();

    // 6. Chronicle: 1908 pure span auto-expands
    await page.goto(`${baseUrl}#/archive/chronicle/1908`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-span-list')).toBeVisible();
    await expect(
      page.getByTestId('chronicle-span-event-syn-span-1906-1910'),
    ).toBeVisible();

    // 7. Chronicle: year quick-jump & invalid year fallback (0 & abc)
    await page.getByTestId('chronicle-year-jump-input').fill('260bce');
    await page
      .getByTestId('chronicle-year-jump-form')
      .getByRole('button', { name: '跳转' })
      .click();
    await expect(page).toHaveURL(/#\/archive\/chronicle\/-260/);

    await page.goto(`${baseUrl}#/archive/chronicle/0`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-invalid-year')).toBeVisible();
    await page.goto(`${baseUrl}#/archive/chronicle/abc`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByTestId('chronicle-invalid-year')).toBeVisible();

    // 8. Event deep links: ?tab=timeline&entry=<id> + BCE ordering in ChronologyView + ?node=<id> + invalid params tolerance
    await page.goto(
      `${baseUrl}#/event/syn-bce-changping-260?tab=timeline&entry=tl-bce-sept`,
      { waitUntil: 'networkidle' },
    );
    await expect(page.getByTestId('chronology-view')).toBeVisible();
    const targetArticle = page.getByTestId('timeline-entry-tl-bce-sept');
    await expect(targetArticle).toHaveAttribute('data-highlighted', 'true');
    // Verify BCE order in ChronologyView (-500 before -260-04 before -260-09)
    const tlOrder = await page
      .locator('[data-testid^="timeline-entry-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(tlOrder).toEqual([
      'timeline-entry-tl-bce-early',
      'timeline-entry-tl-bce-april',
      'timeline-entry-tl-bce-sept',
    ]);

    // ?node= opens inspector drawer
    await page.goto(
      `${baseUrl}#/event/syn-bce-changping-260?node=ev-fictional-foundry-seal`,
      { waitUntil: 'networkidle' },
    );
    await expect(page.getByTestId('node-inspector-drawer')).toBeVisible();
    await page.getByTestId('close-inspector').click();
    await expect(page.getByTestId('node-inspector-drawer')).toHaveCount(0);

    // Invalid entry & node parameters degrade gracefully with 0 errors
    await page.goto(
      `${baseUrl}#/event/syn-bce-changping-260?tab=timeline&entry=no-such-tl&node=no-such-node`,
      { waitUntil: 'networkidle' },
    );
    await expect(page.getByTestId('timeline-entry-missing-notice')).toBeVisible();
    await expect(page.getByTestId('node-inspector-drawer')).toHaveCount(0);

    assertCleanRuntime(c, 'Synthetic N=4 Multi-Scenario');
  });

  test('N=8 synthetic with curation.yaml: expands full showcase (4 latest + 4 hot) and pins featured event first', async ({
    page,
  }) => {
    const c = attachCollector(page);
    const baseUrl = serverN8!.url;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    const latestCards = page
      .getByTestId('home-latest-section')
      .locator('[data-testid^="event-card-"]');
    const hotCards = page
      .getByTestId('home-hot-section')
      .locator('[data-testid^="event-card-"]');

    await expect(latestCards).toHaveCount(4);
    await expect(hotCards).toHaveCount(4);
    await expect(hotCards.first()).toHaveAttribute(
      'data-testid',
      'event-card-syn-batch-event-07',
    );
    await expect(
      page.getByTestId('hot-reason-syn-batch-event-07'),
    ).toContainText('编辑精选');

    assertCleanRuntime(c, 'Synthetic N=8 Featured Showcase');
  });
});
