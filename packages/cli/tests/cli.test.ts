import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { stringify as stringifyYaml } from 'yaml';
import {
  CompiledEventSchema,
  CompiledSiteIndexSchema,
} from '@factwiki/schema';
import { runBuild, runDiff, runValidate } from '../src/index.js';

const CLI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_ENTRY = path.join(CLI_DIR, 'src', 'cli.ts');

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

function writeSampleEvent(
  eventsRoot: string,
  eventId = 'sample-event-79ce',
  overrides?: {
    ev1Status?: 'verified' | 'probable' | 'contested' | 'weakened' | 'refuted';
    extraClaimStatusField?: boolean;
    addCycle?: boolean;
  },
): string {
  const eventDir = path.join(eventsRoot, eventId);
  fs.mkdirSync(eventDir, { recursive: true });

  fs.writeFileSync(
    path.join(eventDir, 'event.yaml'),
    stringifyYaml({
      id: eventId,
      title: '测试史实断代事件',
      subtitle: 'CLI 端到端验证用合成事件图谱',
      dateDisplay: '公元 79 年秋',
      startYear: 79,
      era: 'classical',
      region: '坎帕尼亚',
      category: 'archaeological_dating',
      summary: '用于端到端测试 FactWiki CLI 校验、静态数据编译与 PR 波及差异报告。',
      coreQuestion: '关键炭笔铭文若被推翻，秋季喷发结论是否崩塌？',
      tags: ['考古', '测试'],
      lastUpdated: '2026-01-01',
    }),
    'utf8',
  );

  fs.writeFileSync(
    path.join(eventDir, 'sources.yaml'),
    stringifyYaml({
      sources: [
        {
          id: 'src-excavation',
          title: '庞贝考古简报',
          author: '考古队',
          year: '2018',
          tier: 'archaeological',
          archiveOrCitation: '第五区发掘简报',
          reliability: 0.94,
          biasNote: '炭笔无年份署款，依赖层位判断。',
        },
        {
          id: 'src-letter',
          title: '小普林尼书信',
          author: '小普林尼',
          year: '106',
          tier: 'contemporary',
          archiveOrCitation: '书信集卷六',
          reliability: 0.78,
          biasNote: '抄本谱系存在日期异文。',
        },
      ],
    }),
    'utf8',
  );

  fs.writeFileSync(
    path.join(eventDir, 'evidence.yaml'),
    stringifyYaml({
      evidence: [
        {
          id: 'ev-graffito',
          title: '十月十七日炭笔铭文',
          summary: '封闭火山灰下发现 10 月 17 日炭笔题记。',
          detail: '炭笔字迹极易磨损，若属公元 79 年则喷发必然晚于 10 月 17 日。',
          sourceIds: ['src-excavation'],
          status: overrides?.ev1Status ?? 'verified',
          baseConfidence: 92,
          category: 'archaeological',
          falsificationCriteria: '若地层复核证实该铭文系 78 年留存则推翻。',
          tags: ['铭文'],
        },
        {
          id: 'ev-autumn-fruit',
          title: '炭化秋季果品与厚重毛织物',
          summary: '火山灰中大量出土石榴、核桃及冬季衣物。',
          detail: '农作物成熟季与衣着习惯均指向深秋而非盛夏八月。',
          sourceIds: ['src-excavation'],
          status: 'verified',
          baseConfidence: 88,
          category: 'archaeological',
          falsificationCriteria: '若证明属跨季窖藏干果且非当季采收则削弱。',
          tags: ['物候'],
        },
        {
          id: 'ev-pliny-aug24',
          title: '小普林尼书信主流抄本记为八月二十四日',
          summary: '部分中世纪拉丁文抄本作 nonum kal. Septembres。',
          detail: '传统 8 月 24 日说直接源自拉丁文抄本中的九月朔日前第九日记载。',
          sourceIds: ['src-letter'],
          status: 'contested',
          baseConfidence: 70,
          category: 'documentary',
          falsificationCriteria: '若发现更早写本均记为十一月朔日前第九日则推翻。',
          tags: ['书信'],
        },
      ],
    }),
    'utf8',
  );

  const claims: Record<string, unknown>[] = [
    {
      id: 'sc-october-alive',
      title: '庞贝在 10 月 17 日仍正常运转',
      statement: '至少至公元 79 年 10 月 17 日庞贝城尚未被火山灰掩埋。',
      detail: '由易损炭笔题记提供的时间下限支撑。',
      layer: 'sub_claim',
      priorNote: '依赖 79 年地层归属。',
      tags: ['下限'],
    },
    {
      id: 'cl-autumn-eruption',
      title: '维苏威喷发发生于公元 79 年秋季而非八月',
      statement: '综合铭文与物候证据，毁灭庞贝的喷发发生于 10 月下旬。',
      detail: '必要前提被推翻时将直接崩塌，反驳抄本被推翻时则进一步增强。',
      layer: 'conclusion',
      priorNote: '需结合书信抄本异文权衡。',
      tags: ['核心结论'],
      ...(overrides?.extraClaimStatusField ? { status: 'established' } : {}),
    },
  ];
  fs.writeFileSync(
    path.join(eventDir, 'claims.yaml'),
    stringifyYaml({ claims }),
    'utf8',
  );

  const args = [
    {
      id: 'arg-1',
      fromId: 'ev-graffito',
      toId: 'sc-october-alive',
      relation: 'requires',
      weight: 0.95,
      warrant: '炭笔铭文是证明 10 月 17 日仍在活动的必要前提。',
      criticality: 'keystone',
    },
    {
      id: 'arg-2',
      fromId: 'sc-october-alive',
      toId: 'cl-autumn-eruption',
      relation: 'requires',
      weight: 0.9,
      warrant: '若 10 月 17 日仍正常运转，则喷发必晚于该日。',
      criticality: 'keystone',
    },
    {
      id: 'arg-3',
      fromId: 'ev-autumn-fruit',
      toId: 'cl-autumn-eruption',
      relation: 'supports',
      weight: 0.8,
      warrant: '秋季物候独立佐证秋季喷发结论。',
    },
    {
      id: 'arg-4',
      fromId: 'ev-pliny-aug24',
      toId: 'cl-autumn-eruption',
      relation: 'contradicts',
      weight: 0.75,
      warrant: '八月二十四日抄本记载与秋季说冲突。',
    },
  ];

  if (overrides?.addCycle) {
    args.push({
      id: 'arg-cycle',
      fromId: 'sc-october-alive',
      toId: 'sc-october-alive',
      relation: 'supports',
      weight: 0.5,
      warrant: '非法自环用于测试。',
    });
  }

  fs.writeFileSync(
    path.join(eventDir, 'arguments.yaml'),
    stringifyYaml({ arguments: args }),
    'utf8',
  );

  fs.writeFileSync(
    path.join(eventDir, 'timeline.yaml'),
    stringifyYaml({
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '公元 79 年 10 月 17 日',
          sortKey: '0079-10-17',
          title: '第五区墙面留下炭笔题记',
          summary: '工匠或住户留下 10 月 17 日炭笔题记。',
          phase: '喷发前夕',
          evidenceIds: ['ev-graffito'],
          claimIds: ['sc-october-alive', 'cl-autumn-eruption'],
        },
      ],
    }),
    'utf8',
  );

  fs.writeFileSync(
    path.join(eventDir, 'perspectives.yaml'),
    stringifyYaml({
      perspectives: [
        {
          id: 'persp-autumn',
          school: '考古秋季修正派',
          summary: '综合炭笔铭文与秋季物候主张 10 月下旬喷发。',
          proponents: ['Massimo Osanna'],
          reliesOnEvidenceIds: ['ev-graffito', 'ev-autumn-fruit'],
          challengedByEvidenceIds: ['ev-pliny-aug24'],
          supportedClaimIds: ['cl-autumn-eruption'],
        },
      ],
    }),
    'utf8',
  );

  return eventDir;
}

describe('@factwiki/cli — validate, build, diff', () => {
  it('validates clean YAML bundles and enforces schema + strict refutation impact', () => {
    const tmp = makeTempDir('factwiki-val-');
    const dataDir = path.join(tmp, 'events');
    writeSampleEvent(dataDir, 'sample-event-79ce');

    const res = runValidate({ dataDir });
    expect(res.valid).toBe(true);
    expect(res.loaded).toHaveLength(1);
    expect(res.totalCheckedEvidence).toBe(3);
    expect(res.totalVerifiedRefutationPairs).toBe(4); // graffito->2, fruit->1, pliny->1
  });

  it('rejects hardcoded claim status in YAML and directory ID mismatches', () => {
    const tmp = makeTempDir('factwiki-bad-');
    const dataDir = path.join(tmp, 'events');
    writeSampleEvent(dataDir, 'sample-event-79ce', {
      extraClaimStatusField: true,
    });

    const res = runValidate({ dataDir });
    expect(res.valid).toBe(false);
    expect(res.loadFailures).toHaveLength(1);
    expect(res.loadFailures[0]?.errors.join('\n')).toContain('claims.yaml');

    // Directory name mismatch
    const tmp2 = makeTempDir('factwiki-mismatch-');
    const dataDir2 = path.join(tmp2, 'events');
    const createdDir = writeSampleEvent(dataDir2, 'actual-id-79ce');
    fs.renameSync(createdDir, path.join(dataDir2, 'wrong-folder-name'));

    const res2 = runValidate({ dataDir: dataDir2 });
    expect(res2.valid).toBe(false);
    expect(res2.results[0]?.errors.some((e) => e.code === 'EVENT_ID_MISMATCH')).toBe(
      true,
    );
  });

  it('compiles validated events into schema-compliant static JSON and prunes stale files', () => {
    const tmp = makeTempDir('factwiki-build-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'public-data');
    writeSampleEvent(dataDir, 'sample-event-79ce');

    // Seed a stale JSON file to verify pruning
    fs.mkdirSync(path.join(outDir, 'events'), { recursive: true });
    const staleFile = path.join(outDir, 'events', 'deleted-event.json');
    fs.writeFileSync(staleFile, '{}', 'utf8');

    const res = runBuild({
      dataDir,
      outDir,
      generatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(res.success).toBe(true);
    expect(fs.existsSync(staleFile)).toBe(false);

    const indexJson = JSON.parse(
      fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'),
    );
    const parsedIndex = CompiledSiteIndexSchema.parse(indexJson);
    expect(parsedIndex.stats.totalEvents).toBe(1);
    // Both ev-graffito (collapses cl-autumn-eruption) and ev-autumn-fruit (drops >= 15%) qualify as keystones
    expect(parsedIndex.stats.totalKeystones).toBe(2);
    expect(parsedIndex.events[0]?.topKeystone?.evidenceId).toBe('ev-graffito');
    expect(parsedIndex.events[0]?.topKeystone?.collapsedConclusions).toBe(1);

    const eventJson = JSON.parse(
      fs.readFileSync(
        path.join(outDir, 'events', 'sample-event-79ce.json'),
        'utf8',
      ),
    );
    const parsedEvent = CompiledEventSchema.parse(eventJson);
    expect(parsedEvent.fragility.mostLethalEvidenceId).toBe('ev-graffito');
    expect(parsedEvent.fragility.byEvidence['ev-graffito']?.isKeystone).toBe(true);
    expect(parsedEvent.fragility.byEvidence['ev-autumn-fruit']?.isKeystone).toBe(true);
    expect(parsedEvent.fragility.byEvidence['ev-pliny-aug24']?.isKeystone).toBe(false);
    expect(parsedEvent.layers.conclusionIds).toEqual(['cl-autumn-eruption']);
  });

  it('aborts build and returns non-zero exit code from CLI on invalid/cyclic events', () => {
    const tmp = makeTempDir('factwiki-invalid-cli-');
    const dataDir = path.join(tmp, 'events');
    const outDir = path.join(tmp, 'out');
    writeSampleEvent(dataDir, 'sample-event-79ce', { addCycle: true });

    const buildRes = runBuild({ dataDir, outDir });
    expect(buildRes.success).toBe(false);
    expect(fs.existsSync(path.join(outDir, 'index.json'))).toBe(false);

    const tsxBin = path.join(CLI_DIR, 'node_modules', '.bin', 'tsx');
    let exitCode = 0;
    try {
      execFileSync(tsxBin, [CLI_ENTRY, 'validate', '--data-dir', dataDir], {
        cwd: tmp,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err) {
      exitCode = (err as { status?: number }).status ?? 1;
    }
    expect(exitCode).toBe(1);
  });

  it('computes Epistemic Blast-Radius Markdown diff across two directories and against empty base', () => {
    const tmp = makeTempDir('factwiki-diff-');
    const baseDir = path.join(tmp, 'base');
    const headDir = path.join(tmp, 'head');
    const emptyDir = path.join(tmp, 'empty');
    fs.mkdirSync(emptyDir, { recursive: true });

    writeSampleEvent(baseDir, 'sample-event-79ce', { ev1Status: 'verified' });
    writeSampleEvent(headDir, 'sample-event-79ce', { ev1Status: 'refuted' });

    const outFile = path.join(tmp, 'diff-report.md');
    const res = runDiff({
      base: baseDir,
      head: headDir,
      repoRoot: tmp,
      outputFile: outFile,
    });

    expect(res.reports).toHaveLength(1);
    expect(res.reports[0]?.conclusionChanges[0]?.statusChange).toBe('collapsed');
    expect(res.markdown).toContain('`ev-graffito`');
    expect(res.markdown).toContain('`cl-autumn-eruption`');
    expect(res.markdown).toContain('💥 崩塌');
    expect(fs.readFileSync(outFile, 'utf8')).toBe(res.markdown);

    // Empty base directory (CI first-PR scenario)
    const firstPrDiff = runDiff({
      base: emptyDir,
      head: baseDir,
      repoRoot: tmp,
    });
    expect(firstPrDiff.reports[0]?.changeType).toBe('added');
    expect(firstPrDiff.markdown).toContain('🆕 新增事件');
  });

  it('computes diff directly from git refs (HEAD~1 vs HEAD) and executes CLI binary cleanly', () => {
    const repo = makeTempDir('factwiki-git-');
    const git = (args: string[]) =>
      execFileSync('git', args, {
        cwd: repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'FactWiki Test',
          GIT_AUTHOR_EMAIL: 'test@factwiki.local',
          GIT_COMMITTER_NAME: 'FactWiki Test',
          GIT_COMMITTER_EMAIL: 'test@factwiki.local',
        },
      });

    git(['init', '-b', 'main']);
    const eventsDir = path.join(repo, 'data', 'events');
    writeSampleEvent(eventsDir, 'sample-event-79ce', { ev1Status: 'verified' });
    git(['add', '.']);
    git(['commit', '-m', 'base event']);

    writeSampleEvent(eventsDir, 'sample-event-79ce', { ev1Status: 'refuted' });
    git(['add', '.']);
    git(['commit', '-m', 'refute graffito']);

    const diffFromGit = runDiff({
      base: 'HEAD~1',
      head: 'HEAD',
      repoRoot: repo,
    });
    expect(diffFromGit.reports).toHaveLength(1);
    expect(diffFromGit.reports[0]?.conclusionChanges[0]?.statusChange).toBe(
      'collapsed',
    );
    expect(diffFromGit.markdown).toContain('💥 崩塌');

    // Also run the real CLI entrypoint via tsx
    const tsxBin = path.join(CLI_DIR, 'node_modules', '.bin', 'tsx');
    const cliStdout = execFileSync(
      tsxBin,
      [CLI_ENTRY, 'diff', 'HEAD~1', 'HEAD'],
      { cwd: repo, encoding: 'utf8' },
    );
    expect(cliStdout).toContain('`ev-graffito`');
    expect(cliStdout).toContain('`cl-autumn-eruption`');
  });
});
