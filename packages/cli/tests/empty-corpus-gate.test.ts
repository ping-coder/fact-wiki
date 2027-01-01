import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { CompiledSiteIndexSchema } from '@factwiki/schema';
import { findRepoRoot, runBuild, runValidate } from '../src/index.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = findRepoRoot(THIS_DIR);
const PROD_DATA_DIR = path.join(REPO_ROOT, 'data', 'events');
const PUBLIC_DATA_DIR = path.join(REPO_ROOT, 'apps', 'web', 'public', 'data');
const WEB_DIST_DIR = path.join(REPO_ROOT, 'apps', 'web', 'dist');
const FICTIONAL_FIXTURES_DIR = path.join(
  REPO_ROOT,
  'tests',
  'fixtures',
  'fictional-events',
);

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

/**
 * Forbidden terms, slugs, titles, and entity IDs from the 4 retired benchmark
 * corpora plus isolated fictional fixture identifiers that must NEVER appear in
 * production data, public site source, or built `apps/web/dist/` artifacts.
 */
const FORBIDDEN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  // 1. Xuanwu Gate (626 CE)
  { label: 'xuanwu-slug', regex: /xuanwu-gate-626/i },
  { label: 'xuanwu-zh', regex: /玄武门/ },
  { label: 'xuanwu-en', regex: /xuanwu\s+gate/i },
  { label: 'xuanwu-people', regex: /李世民|李建成|李渊|常何|尉迟恭/ },
  { label: 'xuanwu-ids', regex: /ev-taizong-qijuzhu|ev-changhe-p2640|cl-winner-narrative-bias|src-jiutangshu-64/i },

  // 2. Battle of Changping (260 BCE)
  { label: 'changping-slug', regex: /changping-battle-260bce/i },
  { label: 'changping-zh', regex: /长平之战|坑杀四十万|永录\s*1?\s*号?尸骨坑|睡虎地秦简/ },
  { label: 'changping-en', regex: /battle\s+of\s+changping/i },
  { label: 'changping-people', regex: /白起|赵括|廉颇/ },
  { label: 'changping-ids', regex: /ev-yonglu-pit-130|ev-shiji-400k-burial|cl-400k-figure-inflated|src-shiji-73/i },

  // 3. Cuban Missile Crisis (1962)
  { label: 'cuban-slug', regex: /cuban-missile-crisis-1962/i },
  { label: 'cuban-zh', regex: /古巴导弹|阿尔希波夫|朱庇特导弹|肯尼迪|赫鲁晓夫/ },
  { label: 'cuban-en', regex: /cuban\s+missile\s+crisis|arkhipov/i },
  { label: 'cuban-ids', regex: /ev-arkhipov-veto|ev-rfk-dobrynin-trade|cl-secret-jupiter-deal|src-excomm-tapes/i },

  // 4. Mount Vesuvius / Pompeii (79 CE)
  { label: 'pompeii-slug', regex: /vesuvius-pompeii-79ce/i },
  { label: 'pompeii-zh', regex: /庞贝|维苏威|小普林尼|提图斯银币|炭笔铭文|炭笔题记/ },
  { label: 'pompeii-en', regex: /vesuvius|pompeii|pliny\s+the\s+younger|osanna/i },
  { label: 'pompeii-ids', regex: /ev-charcoal-xvi-k-nov|ev-regio-v-charcoal-graffito|ev-mediceus-aug24|cl-oct24-best-hypothesis|src-pliny-vi-16/i },

  // 5. Isolated fictional test fixtures (must NEVER leak into production)
  { label: 'fictional-fixture-slug', regex: /fictional-chronicle-1042/i },
  { label: 'fictional-fixture-zh', regex: /阿斯托利亚古钟/ },
  { label: 'fictional-fixture-ids', regex: /ev-fictional-foundry-seal|cl-fictional-bell-1042/i },
];

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.json',
  '.map',
  '.svg',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
  '.ts',
  '.tsx',
  '.md',
]);

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function scanPathForLeaks(targetPath: string): string[] {
  const files = fs.existsSync(targetPath)
    ? fs.statSync(targetPath).isDirectory()
      ? walkFiles(targetPath)
      : [targetPath]
    : [];

  const hits: string[] = [];
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (ext && !TEXT_EXTENSIONS.has(ext)) continue;
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    for (const { label, regex } of FORBIDDEN_PATTERNS) {
      const m = content.match(regex);
      if (m) {
        hits.push(`${rel} matched [${label}]: "${m[0]}"`);
      }
    }
  }
  return hits;
}

describe('Phase 1 Production Empty-Corpus & Anti-Leakage Gate', () => {
  it('enforces an empty production corpus under data/events/ (0 events, 0 YAML files)', () => {
    expect(fs.existsSync(PROD_DATA_DIR)).toBe(true);
    const entries = fs
      .readdirSync(PROD_DATA_DIR, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.'));
    expect(entries).toEqual([]);
  });

  it('passes CLI validate and build cleanly on the 0-record production corpus', () => {
    const val = runValidate({ dataDir: PROD_DATA_DIR });
    expect(val.valid).toBe(true);
    expect(val.loaded).toHaveLength(0);
    expect(val.loadFailures).toHaveLength(0);
    expect(val.totalCheckedEvidence).toBe(0);
    expect(val.totalVerifiedRefutationPairs).toBe(0);

    const outDir = makeTempDir('factwiki-empty-build-');
    // Seed a stale legacy file to verify build prunes stale artifacts down to 0
    const staleEventsDir = path.join(outDir, 'events');
    fs.mkdirSync(staleEventsDir, { recursive: true });
    fs.writeFileSync(path.join(staleEventsDir, 'stale-legacy.json'), '{}', 'utf8');

    const built = runBuild({
      dataDir: PROD_DATA_DIR,
      outDir,
      generatedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(built.success).toBe(true);
    expect(built.events).toHaveLength(0);
    expect(built.index).not.toBeNull();

    const indexJson = CompiledSiteIndexSchema.parse(
      JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8')),
    );
    expect(indexJson.events).toEqual([]);
    expect(indexJson.stats).toEqual({
      totalEvents: 0,
      totalSources: 0,
      totalEvidence: 0,
      totalSubClaims: 0,
      totalConclusions: 0,
      totalArguments: 0,
      totalKeystones: 0,
    });

    const eventJsonFiles = fs
      .readdirSync(staleEventsDir)
      .filter((name) => name.endsWith('.json'));
    expect(eventJsonFiles).toEqual([]);
  });

  it('keeps isolated fictional test fixtures valid and strictly outside production data/events/', () => {
    expect(fs.existsSync(FICTIONAL_FIXTURES_DIR)).toBe(true);
    expect(FICTIONAL_FIXTURES_DIR.startsWith(PROD_DATA_DIR)).toBe(false);

    const val = runValidate({ dataDir: FICTIONAL_FIXTURES_DIR });
    expect(val.valid).toBe(true);
    expect(val.loaded).toHaveLength(1);
    expect(val.loaded[0]?.event.event.id).toBe('fictional-chronicle-1042');
    expect(val.totalCheckedEvidence).toBe(4);
    expect(val.totalVerifiedRefutationPairs).toBe(6);
  });

  it('contains zero retired benchmark or fictional fixture leakage in production data, web source, docs, and templates', () => {
    const targets = [
      PROD_DATA_DIR,
      path.join(REPO_ROOT, 'apps', 'web', 'index.html'),
      path.join(REPO_ROOT, 'apps', 'web', 'public'),
      path.join(REPO_ROOT, 'apps', 'web', 'src'),
      path.join(REPO_ROOT, 'README.md'),
      path.join(REPO_ROOT, 'CONTRIBUTING.md'),
      path.join(REPO_ROOT, 'docs', 'architecture.md'),
      path.join(REPO_ROOT, '.github'),
    ];

    const leaks = targets.flatMap((t) => scanPathForLeaks(t));
    expect(leaks).toEqual([]);
  });

  it('scans compiled public/data and production apps/web/dist/ artifacts for zero benchmark leakage and 0 records', () => {
    const requireDist = process.env.FACTWIKI_REQUIRE_DIST === '1';

    if (requireDist) {
      expect(
        fs.existsSync(path.join(WEB_DIST_DIR, 'index.html')),
        'apps/web/dist/index.html must exist when FACTWIKI_REQUIRE_DIST=1',
      ).toBe(true);
      expect(
        fs.existsSync(path.join(WEB_DIST_DIR, 'data', 'index.json')),
        'apps/web/dist/data/index.json must exist when FACTWIKI_REQUIRE_DIST=1',
      ).toBe(true);
    }

    if (fs.existsSync(PUBLIC_DATA_DIR)) {
      const publicLeaks = scanPathForLeaks(PUBLIC_DATA_DIR);
      expect(publicLeaks).toEqual([]);
      const publicIndexPath = path.join(PUBLIC_DATA_DIR, 'index.json');
      if (fs.existsSync(publicIndexPath)) {
        const parsed = CompiledSiteIndexSchema.parse(
          JSON.parse(fs.readFileSync(publicIndexPath, 'utf8')),
        );
        expect(parsed.events).toEqual([]);
        expect(parsed.stats.totalEvents).toBe(0);
        expect(parsed.stats.totalSources).toBe(0);
        expect(parsed.stats.totalEvidence).toBe(0);
        expect(parsed.stats.totalConclusions).toBe(0);
      }
      const publicEventsDir = path.join(PUBLIC_DATA_DIR, 'events');
      if (fs.existsSync(publicEventsDir)) {
        const jsons = fs
          .readdirSync(publicEventsDir)
          .filter((f) => f.endsWith('.json'));
        expect(jsons).toEqual([]);
      }
    }

    if (fs.existsSync(WEB_DIST_DIR)) {
      const distLeaks = scanPathForLeaks(WEB_DIST_DIR);
      expect(distLeaks).toEqual([]);
      const distIndexPath = path.join(WEB_DIST_DIR, 'data', 'index.json');
      if (fs.existsSync(distIndexPath)) {
        const parsed = CompiledSiteIndexSchema.parse(
          JSON.parse(fs.readFileSync(distIndexPath, 'utf8')),
        );
        expect(parsed.events).toEqual([]);
        expect(parsed.stats).toEqual({
          totalEvents: 0,
          totalSources: 0,
          totalEvidence: 0,
          totalSubClaims: 0,
          totalConclusions: 0,
          totalArguments: 0,
          totalKeystones: 0,
        });
      }
      const distEventsDir = path.join(WEB_DIST_DIR, 'data', 'events');
      if (fs.existsSync(distEventsDir)) {
        const jsons = fs
          .readdirSync(distEventsDir)
          .filter((f) => f.endsWith('.json'));
        expect(jsons).toEqual([]);
      }
    }
  });
});
