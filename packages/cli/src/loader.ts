import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { ZodError } from 'zod';
import {
  ArgumentsFileSchema,
  ClaimsFileSchema,
  EVENT_YAML_FILES,
  EventDataSchema,
  EventMetaSchema,
  EvidenceFileSchema,
  PerspectivesFileSchema,
  SourcesFileSchema,
  TimelineFileSchema,
  type EventData,
  type EventYamlFileName,
} from '@factwiki/schema';
import { compareIds } from '@factwiki/engine';

export interface LoadedEventRecord {
  eventDirName: string;
  dirPath: string;
  event: EventData;
}

export interface EventLoadFailure {
  eventDirName: string;
  dirPath: string;
  errors: string[];
}

export interface LoadDirectoryResult {
  loaded: LoadedEventRecord[];
  failures: EventLoadFailure[];
}

/**
 * Resolve the FactWiki monorepo root directory reliably regardless of whether the CLI
 * was invoked from the repo root or from `packages/cli` via `pnpm --filter`.
 */
export function findRepoRoot(startDir: string = process.cwd()): string {
  const candidates = [
    path.resolve(startDir),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
  ];

  for (const base of candidates) {
    let cursor = base;
    for (let depth = 0; depth < 8; depth += 1) {
      if (
        fs.existsSync(path.join(cursor, 'pnpm-workspace.yaml')) ||
        fs.existsSync(path.join(cursor, 'data', 'events'))
      ) {
        return cursor;
      }
      const parent = path.dirname(cursor);
      if (parent === cursor) break;
      cursor = parent;
    }
  }

  return path.resolve(startDir);
}

function formatZodError(fileName: string, err: ZodError): string[] {
  return err.issues.map((issue) => {
    const fieldPath = issue.path.length > 0 ? issue.path.join('.') : '<root>';
    return `${fileName} [${fieldPath}]: ${issue.message}`;
  });
}

/**
 * Parse and strictly Zod-validate the 7 canonical YAML files of a single event.
 */
export function parseEventYamlBundle(
  rawFiles: Partial<Record<EventYamlFileName, string>>,
  sourceLabel: string,
): { event: EventData | null; errors: string[] } {
  const errors: string[] = [];

  for (const fileName of EVENT_YAML_FILES) {
    if (rawFiles[fileName] === undefined) {
      errors.push(`Missing required file: ${fileName} (in ${sourceLabel})`);
    }
  }
  if (errors.length > 0) {
    return { event: null, errors };
  }

  const parsedYaml: Partial<Record<EventYamlFileName, unknown>> = {};
  for (const fileName of EVENT_YAML_FILES) {
    try {
      parsedYaml[fileName] = parseYaml(rawFiles[fileName]!);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${fileName}: YAML syntax error — ${msg}`);
    }
  }
  if (errors.length > 0) {
    return { event: null, errors };
  }

  const parseWith = <T>(
    fileName: EventYamlFileName,
    schema: { parse: (v: unknown) => T },
  ): T | null => {
    try {
      return schema.parse(parsedYaml[fileName]);
    } catch (err) {
      if (err instanceof ZodError) {
        errors.push(...formatZodError(fileName, err));
      } else {
        errors.push(
          `${fileName}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return null;
    }
  };

  const eventMeta = parseWith('event.yaml', EventMetaSchema);
  const sourcesFile = parseWith('sources.yaml', SourcesFileSchema);
  const evidenceFile = parseWith('evidence.yaml', EvidenceFileSchema);
  const claimsFile = parseWith('claims.yaml', ClaimsFileSchema);
  const argumentsFile = parseWith('arguments.yaml', ArgumentsFileSchema);
  const timelineFile = parseWith('timeline.yaml', TimelineFileSchema);
  const perspectivesFile = parseWith('perspectives.yaml', PerspectivesFileSchema);

  if (
    errors.length > 0 ||
    !eventMeta ||
    !sourcesFile ||
    !evidenceFile ||
    !claimsFile ||
    !argumentsFile ||
    !timelineFile ||
    !perspectivesFile
  ) {
    return { event: null, errors };
  }

  try {
    const assembled = EventDataSchema.parse({
      event: eventMeta,
      sources: sourcesFile.sources,
      evidence: evidenceFile.evidence,
      claims: claimsFile.claims,
      arguments: argumentsFile.arguments,
      timeline: timelineFile.timeline,
      perspectives: perspectivesFile.perspectives,
    });
    return { event: assembled, errors: [] };
  } catch (err) {
    if (err instanceof ZodError) {
      errors.push(...formatZodError('event-bundle', err));
    } else {
      errors.push(err instanceof Error ? err.message : String(err));
    }
    return { event: null, errors };
  }
}

/**
 * Load a single event directory containing the 7 canonical YAML files.
 */
export function loadEventFromDir(eventDir: string): {
  record: LoadedEventRecord | null;
  failure: EventLoadFailure | null;
} {
  const resolvedDir = path.resolve(eventDir);
  const eventDirName = path.basename(resolvedDir);
  const rawFiles: Partial<Record<EventYamlFileName, string>> = {};

  for (const fileName of EVENT_YAML_FILES) {
    const filePath = path.join(resolvedDir, fileName);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      rawFiles[fileName] = fs.readFileSync(filePath, 'utf8');
    }
  }

  const { event, errors } = parseEventYamlBundle(rawFiles, resolvedDir);
  if (!event || errors.length > 0) {
    return {
      record: null,
      failure: { eventDirName, dirPath: resolvedDir, errors },
    };
  }

  return {
    record: { eventDirName, dirPath: resolvedDir, event },
    failure: null,
  };
}

/**
 * Discover and load all event directories inside `dataEventsDir`.
 */
export function loadAllEventsFromDir(
  dataEventsDir: string,
): LoadDirectoryResult {
  const resolvedDir = path.resolve(dataEventsDir);
  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Events directory does not exist: ${resolvedDir}`);
  }
  if (!fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Path is not a directory: ${resolvedDir}`);
  }

  // Allow passing a single event directory directly if it contains event.yaml
  if (fs.existsSync(path.join(resolvedDir, 'event.yaml'))) {
    const { record, failure } = loadEventFromDir(resolvedDir);
    return {
      loaded: record ? [record] : [],
      failures: failure ? [failure] : [],
    };
  }

  const entries = fs
    .readdirSync(resolvedDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort(compareIds);

  const loaded: LoadedEventRecord[] = [];
  const failures: EventLoadFailure[] = [];

  for (const dirName of entries) {
    const subDir = path.join(resolvedDir, dirName);
    const { record, failure } = loadEventFromDir(subDir);
    if (record) loaded.push(record);
    if (failure) failures.push(failure);
  }

  return { loaded, failures };
}

/**
 * Load all events from a Git ref (`origin/main`, `HEAD~1`, SHA, etc.) without touching
 * the working tree, reading `data/events/<id>/*.yaml` via `git ls-tree` and `git show`.
 */
export function loadEventsFromGitRef(
  gitRef: string,
  repoRoot: string,
  eventsRelPath = 'data/events',
): Map<string, EventData> {
  // Confirm git ref exists
  try {
    execFileSync('git', ['rev-parse', '--verify', `${gitRef}^{commit}`], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    throw new Error(
      `Target "${gitRef}" is neither an existing directory nor a valid git ref in ${repoRoot}`,
    );
  }

  let fileListOutput = '';
  try {
    fileListOutput = execFileSync(
      'git',
      ['ls-tree', '-r', '--name-only', gitRef, '--', eventsRelPath],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
  } catch {
    return new Map();
  }

  const normalizedPrefix = eventsRelPath.replace(/\/+$/, '') + '/';
  const filesByEvent = new Map<string, Set<string>>();

  for (const rawLine of fileListOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.startsWith(normalizedPrefix)) continue;
    const rel = line.slice(normalizedPrefix.length);
    const parts = rel.split('/');
    if (parts.length !== 2) continue;
    const [eventDirName, fileName] = parts;
    if (!eventDirName || !fileName || eventDirName.startsWith('.')) continue;

    let set = filesByEvent.get(eventDirName);
    if (!set) {
      set = new Set<string>();
      filesByEvent.set(eventDirName, set);
    }
    set.add(fileName);
  }

  const events = new Map<string, EventData>();
  const eventNames = [...filesByEvent.keys()].sort(compareIds);

  for (const eventDirName of eventNames) {
    const available = filesByEvent.get(eventDirName)!;
    const rawFiles: Partial<Record<EventYamlFileName, string>> = {};

    for (const fileName of EVENT_YAML_FILES) {
      if (!available.has(fileName)) continue;
      const gitPath = `${gitRef}:${normalizedPrefix}${eventDirName}/${fileName}`;
      rawFiles[fileName] = execFileSync('git', ['show', gitPath], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }

    const { event, errors } = parseEventYamlBundle(
      rawFiles,
      `${gitRef}:${normalizedPrefix}${eventDirName}`,
    );
    if (!event || errors.length > 0) {
      throw new Error(
        `Failed to parse event "${eventDirName}" from git ref "${gitRef}":\n  - ${errors.join('\n  - ')}`,
      );
    }
    events.set(event.event.id, event);
  }

  return events;
}

/**
 * Load an event map from EITHER a local directory path OR a git ref.
 */
export function loadEventsFromDirOrRef(
  target: string,
  repoRoot: string,
): Map<string, EventData> {
  const candidatePaths = [
    path.resolve(process.cwd(), target),
    path.resolve(repoRoot, target),
  ];

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      const { loaded, failures } = loadAllEventsFromDir(candidate);
      if (failures.length > 0) {
        const details = failures
          .map((f) => `${f.eventDirName}:\n  - ${f.errors.join('\n  - ')}`)
          .join('\n');
        throw new Error(
          `Schema validation failed while loading "${candidate}":\n${details}`,
        );
      }
      const map = new Map<string, EventData>();
      for (const rec of loaded) {
        map.set(rec.event.event.id, rec.event);
      }
      return map;
    }
  }

  return loadEventsFromGitRef(target, repoRoot);
}
