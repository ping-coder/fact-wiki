#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { runBuild } from './commands/build.js';
import { runDiff } from './commands/diff.js';
import { runValidate } from './commands/validate.js';
import { findRepoRoot } from './loader.js';

function printUsage(): void {
  console.log(`FactWiki CLI — Epistemic Truth Maintenance & Corpus Compiler

Usage:
  factwiki validate [--data-dir <dir>] [--manifest <path>] [--figures <path>] [--curation <path>] [--allow-empty] [--require-non-empty]
  factwiki build [--data-dir <dir>] [--out-dir <dir>] [--manifest <path> | --preview-manifest <path>] [--figures <path>] [--curation <path>] [--generated-at <iso>]
  factwiki diff [<base-dir-or-ref>] [<head-dir-or-ref>] [--base <dir-or-ref>] [--head <dir-or-ref>] [--output <file>] [--json]

Defaults:
  --data-dir  <repoRoot>/data/events
  --out-dir   <repoRoot>/apps/web/public/data
  --manifest  (optional; omitted for private staging directories)
  --figures   (optional; auto-discovers <dataDir>/../figures.yaml if present)
  --curation  (optional; auto-discovers <dataDir>/../curation.yaml if present)
  diff base   origin/main (fallback: HEAD)
  diff head   <repoRoot>/data/events
`);
}

function resolveCliPath(
  rawPath: string,
  preferExisting = true,
  repoRoot?: string,
): string {
  if (path.isAbsolute(rawPath)) {
    return rawPath;
  }
  const fromCwd = path.resolve(process.cwd(), rawPath);
  if (preferExisting && !fs.existsSync(fromCwd)) {
    if (process.env.INIT_CWD) {
      const fromInitCwd = path.resolve(process.env.INIT_CWD, rawPath);
      if (fs.existsSync(fromInitCwd)) {
        return fromInitCwd;
      }
    }
    if (repoRoot) {
      const fromRepoRoot = path.resolve(repoRoot, rawPath);
      if (fs.existsSync(fromRepoRoot)) {
        return fromRepoRoot;
      }
    }
  }
  return fromCwd;
}

function parseArgs(rawArgv: string[]): {
  command: string | undefined;
  positional: string[];
  flags: Record<string, string | boolean>;
} {
  const args = rawArgv.filter((arg, idx) => !(arg === '--' && idx <= 1));
  const command = args[0];
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 1; i < args.length; i += 1) {
    const token = args[i];
    if (token === undefined || token === '--') continue;

    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (
          key === 'json' ||
          key === 'allow-empty' ||
          key === 'require-non-empty' ||
          key === 'help' ||
          next === undefined ||
          next.startsWith('--')
        ) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i += 1;
        }
      }
    } else if (token === '-h') {
      flags['help'] = true;
    } else {
      positional.push(token);
    }
  }

  return { command, positional, flags };
}

function main(): void {
  const { command, positional, flags } = parseArgs(process.argv.slice(2));

  if (!command || command === 'help' || command === '--help' || command === '-h' || flags['help']) {
    printUsage();
    process.exit(0);
  }

  const repoRoot = findRepoRoot();
  const defaultDataDir = path.join(repoRoot, 'data', 'events');
  const defaultOutDir = path.join(repoRoot, 'apps', 'web', 'public', 'data');

  const dataDirFlag = flags['data-dir'];
  if (dataDirFlag === true) {
    console.error('FactWiki CLI Error: --data-dir requires a directory path');
    process.exit(1);
  }
  const dataDir =
    typeof dataDirFlag === 'string'
      ? resolveCliPath(dataDirFlag, true, repoRoot)
      : defaultDataDir;

  const outDirFlag = flags['out-dir'];
  if (outDirFlag === true) {
    console.error('FactWiki CLI Error: --out-dir requires a directory path');
    process.exit(1);
  }
  const outDir =
    typeof outDirFlag === 'string'
      ? resolveCliPath(outDirFlag, false, repoRoot)
      : defaultOutDir;

  const manifestFlag = flags['manifest'];
  if (manifestFlag === true) {
    console.error('FactWiki CLI Error: --manifest requires a file path');
    process.exit(1);
  }
  const manifestPath =
    typeof manifestFlag === 'string'
      ? resolveCliPath(manifestFlag, true, repoRoot)
      : undefined;

  const previewManifestFlag = flags['preview-manifest'];
  if (previewManifestFlag === true) {
    console.error(
      'FactWiki CLI Error: --preview-manifest requires a file path',
    );
    process.exit(1);
  }
  const previewManifestPath =
    typeof previewManifestFlag === 'string'
      ? resolveCliPath(previewManifestFlag, true, repoRoot)
      : undefined;

  const figuresFlag = flags['figures'];
  if (figuresFlag === true) {
    console.error('FactWiki CLI Error: --figures requires a file path');
    process.exit(1);
  }
  const figuresPath =
    typeof figuresFlag === 'string'
      ? resolveCliPath(figuresFlag, true, repoRoot)
      : undefined;

  const curationFlag = flags['curation'];
  if (curationFlag === true) {
    console.error('FactWiki CLI Error: --curation requires a file path');
    process.exit(1);
  }
  const curationPath =
    typeof curationFlag === 'string'
      ? resolveCliPath(curationFlag, true, repoRoot)
      : undefined;

  const generatedAtFlag = flags['generated-at'];
  if (generatedAtFlag === true) {
    console.error(
      'FactWiki CLI Error: --generated-at requires an ISO-8601 timestamp',
    );
    process.exit(1);
  }
  const generatedAt =
    typeof generatedAtFlag === 'string' ? generatedAtFlag : undefined;

  try {
    if (command === 'validate') {
      const result = runValidate({
        dataDir,
        allowEmpty: flags['require-non-empty'] === true ? false : true,
        manifestPath,
        figuresPath,
        curationPath,
      });
      for (const line of result.summaryLines) {
        console.log(line);
      }
      if (!result.valid) {
        const manifestErrCount = result.manifestValidation?.errors.length ?? 0;
        const metaErrCount = result.corpusMetaValidation.errors.length;
        console.error(
          `\nValidation FAILED (${result.loadFailures.length} schema failure(s), ` +
            `${result.results.reduce((s, r) => s + r.errors.length, 0)} graph/impact error(s), ` +
            `${manifestErrCount} manifest error(s), ` +
            `${metaErrCount} corpus-meta error(s)).`,
        );
        process.exit(1);
      }
      console.log(
        `\nValidation PASSED: ${result.loaded.length} event(s), ` +
          `${result.totalCheckedEvidence} non-refuted evidence item(s), ` +
          `${result.totalVerifiedRefutationPairs} reachable refutation pair(s) verified.`,
      );
      process.exit(0);
    }

    if (command === 'build') {
      if (manifestPath && previewManifestPath) {
        console.error(
          'FactWiki CLI Error: --manifest and --preview-manifest are mutually exclusive',
        );
        process.exit(1);
      }
      const result = runBuild({
        dataDir,
        outDir,
        manifestPath,
        previewManifestPath,
        figuresPath,
        curationPath,
        generatedAt,
      });
      for (const line of result.validation.summaryLines) {
        console.log(line);
      }
      if (!result.success || !result.index) {
        console.error('\nBuild aborted due to validation errors.');
        process.exit(1);
      }
      console.log(
        `\nBuild SUCCEEDED: compiled ${result.events.length} event(s) into ${outDir} ` +
          `(${result.writtenFiles.length} JSON files, ${result.index.stats.totalKeystones} keystone evidence item(s), ` +
          `${result.index.stats.totalFigures} figure(s), ${result.chronicle?.entries.length ?? 0} chronicle entry(ies)).`,
      );
      process.exit(0);
    }

    if (command === 'diff') {
      const baseFlag = flags['base'];
      const headFlag = flags['head'];
      if (baseFlag === true || headFlag === true) {
        console.error(
          'FactWiki CLI Error: --base and --head each require a directory path or git ref',
        );
        process.exit(1);
      }
      const base =
        (typeof baseFlag === 'string' ? baseFlag : positional[0]) ??
        'origin/main';
      const head =
        (typeof headFlag === 'string' ? headFlag : positional[1]) ??
        defaultDataDir;
      const outputFlag = flags['output'];
      const result = runDiff({
        base,
        head,
        repoRoot,
        format: flags['json'] === true ? 'json' : 'markdown',
        outputFile: typeof outputFlag === 'string' ? outputFlag : undefined,
      });
      process.stdout.write(result.output);
      process.exit(0);
    }

    console.error(`Unknown command: "${command}"\n`);
    printUsage();
    process.exit(1);
  } catch (err) {
    console.error(
      `FactWiki CLI Error: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }
}

main();
