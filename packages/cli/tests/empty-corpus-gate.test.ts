import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  EVENT_YAML_FILES,
  PUBLISHED_MANIFEST_SCHEMA_VERSION,
  PublishedManifestSchema,
} from '@factwiki/schema';
import {
  computeEventContentSha256,
  findRepoRoot,
  loadPublishedManifest,
  runBuild,
  runValidate,
  validatePublishedManifest,
  verifyCompiledDataAgainstManifest,
} from '../src/index.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = findRepoRoot(THIS_DIR);
const PROD_DATA_ROOT = path.join(REPO_ROOT, 'data');
const PROD_DATA_DIR = path.join(REPO_ROOT, 'data', 'events');
const PROD_MANIFEST_PATH = path.join(
  REPO_ROOT,
  'data',
  'published-manifest.json',
);
const PROD_FIGURES_PATH = path.join(REPO_ROOT, 'data', 'figures.yaml');
const PROD_CURATION_PATH = path.join(REPO_ROOT, 'data', 'curation.yaml');
const PUBLIC_DATA_DIR = path.join(REPO_ROOT, 'apps', 'web', 'public', 'data');
const WEB_DIST_DIR = path.join(REPO_ROOT, 'apps', 'web', 'dist');
const FICTIONAL_FIXTURES_DIR = path.join(
  REPO_ROOT,
  'tests',
  'fixtures',
  'fictional-events',
);
const FICTIONAL_FIXTURE_EVENT_DIR = path.join(
  FICTIONAL_FIXTURES_DIR,
  'fictional-chronicle-1042',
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
 * Isolated fictional test fixture identifiers & phrases that must NEVER leak
 * into production data, published manifest, public site source, or compiled
 * production `apps/web/dist/` artifacts.
 *
 * NOTE: Broad real historical person/event names are intentionally NOT
 * blacklisted here so future signed-off historical entries are never falsely
 * blocked; release integrity is enforced by `data/published-manifest.json`.
 */
const FICTIONAL_LEAK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'fictional-fixture-slug', regex: /fictional-chronicle-1042/i },
  { label: 'fictional-fixture-zh', regex: /阿斯托利亚古钟/ },
  { label: 'fictional-fixture-en', regex: /astoria\s+bell/i },
  {
    label: 'fictional-fixture-ids',
    regex:
      /ev-fictional-foundry-seal|ev-fictional-alloy-assay|ev-fictional-copyist-note|ev-fictional-rim-wear|sc-fictional-casting-date|cl-fictional-bell-1042|persp-fictional-metallurgy/i,
  },
];

/**
 * Private preview mode markers that must NEVER appear in default production
 * `apps/web/dist/` builds (when `VITE_FACTWIKI_PREVIEW` is not enabled).
 */
const PRODUCTION_PREVIEW_LEAK_PATTERNS: Array<{ label: string; regex: RegExp }> =
  [
    { label: 'preview-banner-testid', regex: /preview-mode-banner/i },
    { label: 'preview-draft-badge-testid', regex: /preview-draft-badge/i },
    { label: 'preview-default-zh', regex: /私有预演模式/ },
    { label: 'preview-draft-zh', regex: /未发布草稿，仅限内部审阅/ },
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

function scanPathForPatterns(
  targetPath: string,
  patterns: Array<{ label: string; regex: RegExp }>,
  baseDir = REPO_ROOT,
): string[] {
  const files = fs.existsSync(targetPath)
    ? fs.statSync(targetPath).isDirectory()
      ? walkFiles(targetPath)
      : [targetPath]
    : [];

  const hits: string[] = [];
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (ext && !TEXT_EXTENSIONS.has(ext)) continue;
    const rel = path.relative(baseDir, file);
    const content = fs.readFileSync(file, 'utf8');
    for (const { label, regex } of patterns) {
      const m = content.match(regex);
      if (m) {
        hits.push(`${rel} matched [${label}]: "${m[0]}"`);
      }
    }
  }
  return hits;
}

function copySyntheticEvent(
  eventsRoot: string,
  eventId: string,
  options?: { keepFictionalCopy?: boolean },
): string {
  const targetDir = path.join(eventsRoot, eventId);
  fs.mkdirSync(targetDir, { recursive: true });
  for (const fileName of EVENT_YAML_FILES) {
    fs.copyFileSync(
      path.join(FICTIONAL_FIXTURE_EVENT_DIR, fileName),
      path.join(targetDir, fileName),
    );
  }
  if (!options?.keepFictionalCopy) {
    const meta = parseYaml(
      fs.readFileSync(path.join(targetDir, 'event.yaml'), 'utf8'),
    ) as Record<string, unknown>;
    meta['id'] = eventId;
    meta['title'] = `合成门禁测试条目（${eventId}）`;
    meta['englishTitle'] = `Synthetic Gate Event (${eventId})`;
    fs.writeFileSync(
      path.join(targetDir, 'event.yaml'),
      stringifyYaml(meta),
      'utf8',
    );
  }
  return targetDir;
}

function writeManifest(
  manifestPath: string,
  events: Array<{
    eventId: string;
    batchId: string;
    approvedAt: string;
    contentSha256: string;
    revision?: number;
  }>,
): void {
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        schemaVersion: PUBLISHED_MANIFEST_SCHEMA_VERSION,
        events,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
}

describe('Published-Manifest & Anti-Fictional-Leakage Release Gate', () => {
  it('enforces strict data/published-manifest.json alignment against data/events/ (supports 0 or >=1 manifested events)', () => {
    expect(fs.existsSync(PROD_DATA_DIR)).toBe(true);
    expect(fs.existsSync(PROD_MANIFEST_PATH)).toBe(true);

    // SDD §1.6: data/ top-level whitelist (only events, published-manifest.json, figures.yaml, curation.yaml)
    const allowedDataTopLevel = new Set([
      'events',
      'published-manifest.json',
      'figures.yaml',
      'curation.yaml',
    ]);
    const strayDataEntries = fs
      .readdirSync(PROD_DATA_ROOT, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.') && !allowedDataTopLevel.has(e.name))
      .map((e) => e.name);
    expect(strayDataEntries).toEqual([]);

    const manifest = loadPublishedManifest(PROD_MANIFEST_PATH);
    expect(PublishedManifestSchema.parse(manifest)).toEqual(manifest);

    const val = runValidate({
      dataDir: PROD_DATA_DIR,
      manifestPath: PROD_MANIFEST_PATH,
    });
    expect(val.valid).toBe(true);
    expect(val.loadFailures).toEqual([]);
    expect(val.manifestValidation?.valid).toBe(true);
    expect(val.loaded).toHaveLength(manifest.events.length);

    // Compile production data/events/ into an isolated temp output dir and verify 1-to-1 match with manifest
    const outDir = makeTempDir('factwiki-manifest-build-');
    const staleEventsDir = path.join(outDir, 'events');
    fs.mkdirSync(staleEventsDir, { recursive: true });
    fs.writeFileSync(path.join(staleEventsDir, 'stale-unlisted.json'), '{}', 'utf8');

    const built = runBuild({
      dataDir: PROD_DATA_DIR,
      outDir,
      manifestPath: PROD_MANIFEST_PATH,
      generatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(built.success).toBe(true);
    expect(fs.existsSync(path.join(staleEventsDir, 'stale-unlisted.json'))).toBe(
      false,
    );

    const compiledVerify = verifyCompiledDataAgainstManifest({
      dataOutDir: outDir,
      manifestPath: PROD_MANIFEST_PATH,
    });
    expect(compiledVerify.valid).toBe(true);
    expect(compiledVerify.errors).toEqual([]);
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

  it('permanently blocks fictional test fixture leakage in production data, manifest, web source, docs, and templates without blocking real historical topics', () => {
    const targets = [
      PROD_DATA_DIR,
      PROD_MANIFEST_PATH,
      PROD_FIGURES_PATH,
      PROD_CURATION_PATH,
      path.join(REPO_ROOT, 'apps', 'web', 'index.html'),
      path.join(REPO_ROOT, 'apps', 'web', 'public'),
      path.join(REPO_ROOT, 'apps', 'web', 'src'),
      path.join(REPO_ROOT, 'README.md'),
      path.join(REPO_ROOT, 'CONTRIBUTING.md'),
      path.join(REPO_ROOT, 'docs', 'architecture.md'),
      path.join(REPO_ROOT, '.github'),
    ];

    const leaks = targets.flatMap((t) =>
      scanPathForPatterns(t, FICTIONAL_LEAK_PATTERNS),
    );
    expect(leaks).toEqual([]);

    // Confirm real historical subjects are NOT false-positived by the fictional-fixture scanner
    const sampleDir = makeTempDir('factwiki-real-history-ok-');
    const sampleFile = path.join(sampleDir, 'note.md');
    fs.writeFileSync(
      sampleFile,
      '真实历史研究题材不应被关键词误杀：玄武门、长平之战、古巴导弹危机、庞贝古城、李世民、白起、肯尼迪。',
      'utf8',
    );
    expect(
      scanPathForPatterns(sampleDir, FICTIONAL_LEAK_PATTERNS, sampleDir),
    ).toEqual([]);
  });

  it('verifies compiled public/data and production apps/web/dist/ match data/published-manifest.json 1-to-1 with zero fictional or preview leaks', () => {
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
      expect(
        fs.existsSync(path.join(WEB_DIST_DIR, 'data', 'chronicle.json')),
        'apps/web/dist/data/chronicle.json must exist when FACTWIKI_REQUIRE_DIST=1',
      ).toBe(true);
    }

    if (fs.existsSync(PUBLIC_DATA_DIR)) {
      expect(
        scanPathForPatterns(PUBLIC_DATA_DIR, FICTIONAL_LEAK_PATTERNS),
      ).toEqual([]);
      if (fs.existsSync(path.join(PUBLIC_DATA_DIR, 'index.json'))) {
        const res = verifyCompiledDataAgainstManifest({
          dataOutDir: PUBLIC_DATA_DIR,
          manifestPath: PROD_MANIFEST_PATH,
        });
        expect(res.errors).toEqual([]);
        expect(res.valid).toBe(true);
      }
    }

    if (fs.existsSync(WEB_DIST_DIR)) {
      expect(
        scanPathForPatterns(WEB_DIST_DIR, FICTIONAL_LEAK_PATTERNS),
      ).toEqual([]);
      expect(
        scanPathForPatterns(WEB_DIST_DIR, PRODUCTION_PREVIEW_LEAK_PATTERNS),
      ).toEqual([]);
      const distDataDir = path.join(WEB_DIST_DIR, 'data');
      if (fs.existsSync(path.join(distDataDir, 'index.json'))) {
        const res = verifyCompiledDataAgainstManifest({
          dataOutDir: distDataDir,
          manifestPath: PROD_MANIFEST_PATH,
        });
        expect(res.errors).toEqual([]);
        expect(res.valid).toBe(true);
      }
    }
  });
});

describe('Anti-Bypass Manifest & Leak Gate Scenarios (isolated temp fixtures)', () => {
  it('passes on an empty archive with empty manifest even when orphan figures.yaml exists, producing zero figures and empty chronicle', () => {
    const tmp = makeTempDir('factwiki-gate-empty-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    const figuresPath = path.join(tmp, 'figures.yaml');
    fs.mkdirSync(dataDir, { recursive: true });
    writeManifest(manifestPath, []);
    fs.writeFileSync(
      figuresPath,
      stringifyYaml({
        schemaVersion: '1.0.0',
        figures: [{ id: 'orphan-fig', name: '孤立人物', birthYear: 1893 }],
      }),
      'utf8',
    );

    const val = runValidate({ dataDir, manifestPath, figuresPath });
    expect(val.valid).toBe(true);
    expect(val.manifestValidation?.valid).toBe(true);
    expect(
      val.corpusMetaValidation.warnings.some(
        (w) => w.code === 'ORPHAN_FIGURE_REGISTRY_ENTRY',
      ),
    ).toBe(true);

    const built = runBuild({ dataDir, outDir, manifestPath, figuresPath });
    expect(built.success).toBe(true);
    expect(built.index?.stats.totalFigures).toBe(0);
    expect(built.index?.figures).toEqual([]);
    expect(built.index?.yearRange).toBeNull();
    expect(built.index?.yearStats).toEqual([]);
    expect(built.chronicle?.entries).toEqual([]);

    const compiled = verifyCompiledDataAgainstManifest({
      dataOutDir: outDir,
      manifestPath,
    });
    expect(compiled.errors).toEqual([]);
    expect(compiled.valid).toBe(true);
  });

  it('rejects stray top-level JSON, missing/mismatched chronicle.json, leaked isPreviewDraft, and orphan figures in verifyCompiledDataAgainstManifest', () => {
    const tmp = makeTempDir('factwiki-gate-compiled-hardening-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    const evDir = copySyntheticEvent(dataDir, 'synthetic-hardened-1042');
    const sha = computeEventContentSha256(evDir);
    writeManifest(manifestPath, [
      {
        eventId: 'synthetic-hardened-1042',
        batchId: 'batch-h1',
        approvedAt: '2027-01-01T00:00:00.000Z',
        contentSha256: sha,
        revision: 1,
      },
    ]);

    const built = runBuild({ dataDir, outDir, manifestPath });
    expect(built.success).toBe(true);
    expect(
      verifyCompiledDataAgainstManifest({ dataOutDir: outDir, manifestPath })
        .valid,
    ).toBe(true);

    // 1. Stray top-level JSON rejected
    const strayPath = path.join(outDir, 'rogue-top.json');
    fs.writeFileSync(strayPath, '{}', 'utf8');
    let res = verifyCompiledDataAgainstManifest({ dataOutDir: outDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('rogue-top.json');
    fs.unlinkSync(strayPath);

    // 2. Missing chronicle.json rejected
    const chroniclePath = path.join(outDir, 'chronicle.json');
    const origChronicle = fs.readFileSync(chroniclePath, 'utf8');
    fs.unlinkSync(chroniclePath);
    res = verifyCompiledDataAgainstManifest({ dataOutDir: outDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('chronicle.json');

    // 3. Mismatched chronicle entries rejected
    fs.writeFileSync(
      chroniclePath,
      JSON.stringify({
        schemaVersion: '1.0.0',
        generatedAt: '2027-01-01T00:00:00.000Z',
        entries: [],
      }),
      'utf8',
    );
    res = verifyCompiledDataAgainstManifest({ dataOutDir: outDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('do not match');
    fs.writeFileSync(chroniclePath, origChronicle, 'utf8');

    // 4. Leaked isPreviewDraft=true in index.json rejected
    const indexPath = path.join(outDir, 'index.json');
    const origIndex = fs.readFileSync(indexPath, 'utf8');
    const parsedIndex = JSON.parse(origIndex);
    parsedIndex.events[0].isPreviewDraft = true;
    fs.writeFileSync(indexPath, JSON.stringify(parsedIndex), 'utf8');
    res = verifyCompiledDataAgainstManifest({ dataOutDir: outDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('isPreviewDraft=true');

    // 5. Leaked orphan figure in index.json rejected
    const parsedOrphan = JSON.parse(origIndex);
    parsedOrphan.stats.totalFigures = 1;
    parsedOrphan.figures = [
      {
        id: 'leaked-orphan',
        name: '孤立泄漏',
        aliases: [],
        era: 'modern',
        domains: [],
        isRegistered: true,
        featured: false,
        protagonistEventCount: 1,
        keyParticipantEventCount: 0,
        mentionedEventCount: 0,
        totalEventCount: 1,
        startYear: 1900,
        endYear: 1900,
        sampleEventIds: ['synthetic-hardened-1042'],
      },
    ];
    fs.writeFileSync(indexPath, JSON.stringify(parsedOrphan), 'utf8');
    res = verifyCompiledDataAgainstManifest({ dataOutDir: outDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('orphan');
    fs.writeFileSync(indexPath, origIndex, 'utf8');
  });

  it('passes on a validly signed-off synthetic event and matching compiled JSON artifacts', () => {
    const tmp = makeTempDir('factwiki-gate-valid-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    const evDir = copySyntheticEvent(dataDir, 'synthetic-signed-1042');
    const sha = computeEventContentSha256(evDir);

    writeManifest(manifestPath, [
      {
        eventId: 'synthetic-signed-1042',
        batchId: 'batch-2026-001',
        approvedAt: '2026-01-01T00:00:00.000Z',
        contentSha256: sha,
        revision: 1,
      },
    ]);

    const val = runValidate({ dataDir, manifestPath });
    expect(val.valid).toBe(true);
    expect(val.manifestValidation?.valid).toBe(true);

    const built = runBuild({ dataDir, outDir, manifestPath });
    expect(built.success).toBe(true);

    const compiled = verifyCompiledDataAgainstManifest({
      dataOutDir: outDir,
      manifestPath,
    });
    expect(compiled.valid).toBe(true);

    // Extra or missing compiled event JSON must be rejected
    fs.writeFileSync(path.join(outDir, 'events', 'rogue-extra.json'), '{}', 'utf8');
    const extraCheck = verifyCompiledDataAgainstManifest({
      dataOutDir: outDir,
      manifestPath,
    });
    expect(extraCheck.valid).toBe(false);
    expect(extraCheck.errors.join('\n')).toContain('rogue-extra.json');
  });

  it('blocks tampering with ANY of the 7 YAML files via SHA-256 mismatch', () => {
    for (const fileName of EVENT_YAML_FILES) {
      const tmp = makeTempDir('factwiki-gate-tamper-');
      const dataDir = path.join(tmp, 'events');
      const manifestPath = path.join(tmp, 'published-manifest.json');
      const evDir = copySyntheticEvent(dataDir, 'synthetic-tamper-1042');
      const sha = computeEventContentSha256(evDir);

      writeManifest(manifestPath, [
        {
          eventId: 'synthetic-tamper-1042',
          batchId: 'batch-tamper',
          approvedAt: '2026-01-01T00:00:00.000Z',
          contentSha256: sha,
        },
      ]);

      // Tamper with this specific YAML file while keeping YAML syntactically valid
      fs.appendFileSync(path.join(evDir, fileName), '\n# tampered\n', 'utf8');

      const res = runValidate({ dataDir, manifestPath });
      expect(res.valid, `Tampering ${fileName} must fail validation`).toBe(false);
      expect(
        res.manifestValidation?.errors.some(
          (e) => e.code === 'CONTENT_SHA256_MISMATCH',
        ),
      ).toBe(true);
    }
  });

  it('blocks unregistered event directories under data/events/', () => {
    const tmp = makeTempDir('factwiki-gate-unreg-');
    const dataDir = path.join(tmp, 'events');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    copySyntheticEvent(dataDir, 'unregistered-draft-1042');
    writeManifest(manifestPath, []);

    const res = runValidate({ dataDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(
      res.manifestValidation?.errors.some(
        (e) =>
          e.code === 'UNREGISTERED_EVENT' &&
          e.eventId === 'unregistered-draft-1042',
      ),
    ).toBe(true);
  });

  it('blocks dangling entries in published-manifest.json', () => {
    const tmp = makeTempDir('factwiki-gate-dangling-');
    const dataDir = path.join(tmp, 'events');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    fs.mkdirSync(dataDir, { recursive: true });
    writeManifest(manifestPath, [
      {
        eventId: 'ghost-missing-event',
        batchId: 'batch-ghost',
        approvedAt: '2026-01-01T00:00:00.000Z',
        contentSha256: 'a'.repeat(64),
      },
    ]);

    const res = runValidate({ dataDir, manifestPath });
    expect(res.valid).toBe(false);
    expect(
      res.manifestValidation?.errors.some(
        (e) =>
          e.code === 'DANGLING_MANIFEST_ENTRY' &&
          e.eventId === 'ghost-missing-event',
      ),
    ).toBe(true);
  });

  it('blocks extra non-7-YAML files or private sidecars inside an event directory', () => {
    const tmp = makeTempDir('factwiki-gate-extra-file-');
    const dataDir = path.join(tmp, 'events');
    const manifestPath = path.join(tmp, 'published-manifest.json');
    const evDir = copySyntheticEvent(dataDir, 'synthetic-sidecar-1042');
    const sha = computeEventContentSha256(evDir);
    writeManifest(manifestPath, [
      {
        eventId: 'synthetic-sidecar-1042',
        batchId: 'batch-sidecar',
        approvedAt: '2026-01-01T00:00:00.000Z',
        contentSha256: sha,
      },
    ]);

    // Drop a private sidecar file into the event directory
    fs.writeFileSync(
      path.join(evDir, 'review-notes.md'),
      'private review draft',
      'utf8',
    );

    expect(() => computeEventContentSha256(evDir)).toThrow(/review-notes\.md/);

    const manifestRes = validatePublishedManifest({ dataDir, manifestPath });
    expect(manifestRes.valid).toBe(false);
    expect(
      manifestRes.errors.some((e) => e.code === 'UNEXPECTED_EVENT_FILES'),
    ).toBe(true);

    const val = runValidate({ dataDir, manifestPath });
    expect(val.valid).toBe(false);
  });

  it('blocks fictional test fixture leakage into compiled build artifacts', () => {
    const tmp = makeTempDir('factwiki-gate-fictional-leak-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    copySyntheticEvent(dataDir, 'fictional-chronicle-1042', {
      keepFictionalCopy: true,
    });

    const built = runBuild({ dataDir, outDir });
    expect(built.success).toBe(true);

    const leaks = scanPathForPatterns(outDir, FICTIONAL_LEAK_PATTERNS, tmp);
    expect(leaks.length).toBeGreaterThan(0);
    expect(leaks.join('\n')).toContain('fictional-chronicle-1042');
  });
});
