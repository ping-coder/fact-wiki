import fs from 'node:fs';
import path from 'node:path';
import { ZodError } from 'zod';
import {
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  PublishedManifestSchema,
  SORTED_EVENT_YAML_FILES,
  computeEventBundleContentSha256,
  type CompiledSiteIndex,
  type EventYamlFileName,
  type PublishedManifest,
} from '@factwiki/schema';
import { compareIds } from '@factwiki/engine';

export const DEFAULT_MANIFEST_REL_PATH = 'data/published-manifest.json';

const CANONICAL_YAML_SET = new Set<string>(SORTED_EVENT_YAML_FILES);

export interface EventDirectoryInspection {
  valid: boolean;
  eventDir: string;
  missingFiles: EventYamlFileName[];
  unexpectedEntries: string[];
}

export type ManifestValidationIssueCode =
  | 'MANIFEST_READ_ERROR'
  | 'MANIFEST_SCHEMA_INVALID'
  | 'DATA_DIR_INVALID'
  | 'UNEXPECTED_EVENT_FILES'
  | 'UNREGISTERED_EVENT'
  | 'DANGLING_MANIFEST_ENTRY'
  | 'CONTENT_SHA256_MISMATCH'
  | 'EVENT_HASH_ERROR';

export interface ManifestValidationIssue {
  code: ManifestValidationIssueCode;
  eventId?: string;
  message: string;
}

export interface ManifestValidationResult {
  valid: boolean;
  manifestPath: string;
  dataDir: string;
  manifest: PublishedManifest | null;
  computedHashes: Record<string, string>;
  errors: ManifestValidationIssue[];
}

export interface CompiledManifestVerificationResult {
  valid: boolean;
  dataOutDir: string;
  manifestPath: string;
  manifest: PublishedManifest | null;
  index: CompiledSiteIndex | null;
  errors: string[];
}

function formatZodIssues(err: ZodError): string {
  return err.issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? issue.path.join('.') : '<root>';
      return `[${loc}] ${issue.message}`;
    })
    .join('; ');
}

/**
 * Inspect an event directory to verify it contains strictly the 7 canonical
 * YAML files as regular files, with zero extra files, dotfiles, or subdirs.
 */
export function inspectEventDirectoryFiles(
  eventDir: string,
): EventDirectoryInspection {
  const resolved = path.resolve(eventDir);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Event directory does not exist or is not a directory: ${resolved}`);
  }

  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  const presentRegularFiles = new Set<string>();
  const unexpectedEntries: string[] = [];

  for (const entry of entries) {
    if (CANONICAL_YAML_SET.has(entry.name) && entry.isFile()) {
      presentRegularFiles.add(entry.name);
    } else {
      unexpectedEntries.push(entry.name);
    }
  }

  unexpectedEntries.sort(compareIds);

  const missingFiles = SORTED_EVENT_YAML_FILES.filter(
    (name) => !presentRegularFiles.has(name),
  );

  return {
    valid: missingFiles.length === 0 && unexpectedEntries.length === 0,
    eventDir: resolved,
    missingFiles,
    unexpectedEntries,
  };
}

/**
 * Compute the deterministic `contentSha256` digest for an event directory on
 * disk. Strictly requires that `eventDir` contains ONLY the 7 canonical YAML
 * files; delegates hashing to `@factwiki/schema`'s pure
 * `computeEventBundleContentSha256` so public and private repos stay 100% identical.
 */
export function computeEventContentSha256(eventDir: string): string {
  const inspection = inspectEventDirectoryFiles(eventDir);
  if (!inspection.valid) {
    const parts: string[] = [];
    if (inspection.missingFiles.length > 0) {
      parts.push(`missing required file(s): ${inspection.missingFiles.join(', ')}`);
    }
    if (inspection.unexpectedEntries.length > 0) {
      parts.push(
        `unexpected non-canonical entry(ies): ${inspection.unexpectedEntries.join(', ')}`,
      );
    }
    throw new Error(
      `Invalid event directory "${inspection.eventDir}" — ${parts.join('; ')}`,
    );
  }

  const rawFiles: Record<string, string> = {};
  for (const fileName of SORTED_EVENT_YAML_FILES) {
    rawFiles[fileName] = fs.readFileSync(
      path.join(inspection.eventDir, fileName),
      'utf8',
    );
  }

  return computeEventBundleContentSha256(rawFiles);
}

/**
 * Load and strictly validate `published-manifest.json` against
 * `PublishedManifestSchema` (`.strict()`, unique `eventId`, valid SHA-256).
 */
export function loadPublishedManifest(manifestPath: string): PublishedManifest {
  const resolved = path.resolve(manifestPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Published manifest file does not exist: ${resolved}`);
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Published manifest is not valid JSON (${resolved}): ${msg}`);
  }

  try {
    return PublishedManifestSchema.parse(parsedJson);
  } catch (err) {
    if (err instanceof ZodError) {
      throw new Error(
        `Published manifest failed schema validation (${resolved}): ${formatZodIssues(err)}`,
      );
    }
    throw err;
  }
}

/**
 * Validate strict 1-to-1 integrity between `data/events/` and `published-manifest.json`:
 * 1. Manifest conforms to strict `PublishedManifestSchema`.
 * 2. Every event directory in `dataDir` is registered in the manifest, contains
 *    ONLY the 7 canonical YAML files, and matches `contentSha256` exactly.
 * 3. Every entry in the manifest points to an existing event directory (no dangling entries).
 */
export function validatePublishedManifest(options: {
  dataDir: string;
  manifestPath: string;
}): ManifestValidationResult {
  const resolvedDataDir = path.resolve(options.dataDir);
  const resolvedManifestPath = path.resolve(options.manifestPath);
  const errors: ManifestValidationIssue[] = [];
  const computedHashes: Record<string, string> = {};

  let manifest: PublishedManifest | null = null;
  if (!fs.existsSync(resolvedManifestPath)) {
    errors.push({
      code: 'MANIFEST_READ_ERROR',
      message: `Published manifest file not found: ${resolvedManifestPath}`,
    });
    return {
      valid: false,
      manifestPath: resolvedManifestPath,
      dataDir: resolvedDataDir,
      manifest: null,
      computedHashes,
      errors,
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(fs.readFileSync(resolvedManifestPath, 'utf8'));
  } catch (err) {
    errors.push({
      code: 'MANIFEST_READ_ERROR',
      message: `Failed to parse manifest JSON (${resolvedManifestPath}): ${
        err instanceof Error ? err.message : String(err)
      }`,
    });
    return {
      valid: false,
      manifestPath: resolvedManifestPath,
      dataDir: resolvedDataDir,
      manifest: null,
      computedHashes,
      errors,
    };
  }

  const schemaResult = PublishedManifestSchema.safeParse(parsedJson);
  if (!schemaResult.success) {
    errors.push({
      code: 'MANIFEST_SCHEMA_INVALID',
      message: `Manifest schema invalid (${resolvedManifestPath}): ${formatZodIssues(
        schemaResult.error,
      )}`,
    });
    return {
      valid: false,
      manifestPath: resolvedManifestPath,
      dataDir: resolvedDataDir,
      manifest: null,
      computedHashes,
      errors,
    };
  }
  manifest = schemaResult.data;

  if (!fs.existsSync(resolvedDataDir) || !fs.statSync(resolvedDataDir).isDirectory()) {
    errors.push({
      code: 'DATA_DIR_INVALID',
      message: `Events directory does not exist or is not a directory: ${resolvedDataDir}`,
    });
    return {
      valid: false,
      manifestPath: resolvedManifestPath,
      dataDir: resolvedDataDir,
      manifest,
      computedHashes,
      errors,
    };
  }

  const dirEntries = fs.readdirSync(resolvedDataDir, { withFileTypes: true });
  const eventDirNames: string[] = [];
  const strayTopLevelFiles: string[] = [];

  for (const entry of dirEntries) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      eventDirNames.push(entry.name);
    } else if (!entry.name.startsWith('.')) {
      strayTopLevelFiles.push(entry.name);
    }
  }
  eventDirNames.sort(compareIds);
  strayTopLevelFiles.sort(compareIds);

  if (strayTopLevelFiles.length > 0) {
    errors.push({
      code: 'UNEXPECTED_EVENT_FILES',
      message: `Unexpected non-directory file(s) under ${resolvedDataDir}: ${strayTopLevelFiles.join(', ')}`,
    });
  }

  const manifestById = new Map(
    manifest.events.map((entry) => [entry.eventId, entry]),
  );
  const eventDirSet = new Set(eventDirNames);

  for (const dirName of eventDirNames) {
    const subDir = path.join(resolvedDataDir, dirName);
    const inspection = inspectEventDirectoryFiles(subDir);
    if (!inspection.valid) {
      const reasons: string[] = [];
      if (inspection.missingFiles.length > 0) {
        reasons.push(`missing [${inspection.missingFiles.join(', ')}]`);
      }
      if (inspection.unexpectedEntries.length > 0) {
        reasons.push(`unexpected [${inspection.unexpectedEntries.join(', ')}]`);
      }
      errors.push({
        code: 'UNEXPECTED_EVENT_FILES',
        eventId: dirName,
        message: `Event directory "${dirName}" must contain ONLY the 7 canonical YAML files (${reasons.join('; ')})`,
      });
    }

    const entry = manifestById.get(dirName);
    if (!entry) {
      errors.push({
        code: 'UNREGISTERED_EVENT',
        eventId: dirName,
        message: `Event directory "${dirName}" is not registered in ${resolvedManifestPath}`,
      });
    }

    if (inspection.valid) {
      try {
        const actualSha = computeEventContentSha256(subDir);
        computedHashes[dirName] = actualSha;
        if (entry && actualSha !== entry.contentSha256) {
          errors.push({
            code: 'CONTENT_SHA256_MISMATCH',
            eventId: dirName,
            message:
              `Event "${dirName}" contentSha256 mismatch: manifest expects ${entry.contentSha256}, ` +
              `computed ${actualSha}`,
          });
        }
      } catch (err) {
        errors.push({
          code: 'EVENT_HASH_ERROR',
          eventId: dirName,
          message: `Failed to compute contentSha256 for "${dirName}": ${
            err instanceof Error ? err.message : String(err)
          }`,
        });
      }
    }
  }

  for (const entry of manifest.events) {
    if (!eventDirSet.has(entry.eventId)) {
      errors.push({
        code: 'DANGLING_MANIFEST_ENTRY',
        eventId: entry.eventId,
        message: `Manifest entry "${entry.eventId}" has no corresponding directory under ${resolvedDataDir}`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    manifestPath: resolvedManifestPath,
    dataDir: resolvedDataDir,
    manifest,
    computedHashes,
    errors,
  };
}

/**
 * Verify that compiled static JSON artifacts (`<dataOutDir>/index.json` and
 * `<dataOutDir>/events/*.json`) correspond strictly 1-to-1 with `published-manifest.json`.
 */
export function verifyCompiledDataAgainstManifest(options: {
  dataOutDir: string;
  manifestPath: string;
}): CompiledManifestVerificationResult {
  const resolvedOutDir = path.resolve(options.dataOutDir);
  const resolvedManifestPath = path.resolve(options.manifestPath);
  const errors: string[] = [];

  let manifest: PublishedManifest | null = null;
  try {
    manifest = loadPublishedManifest(resolvedManifestPath);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return {
      valid: false,
      dataOutDir: resolvedOutDir,
      manifestPath: resolvedManifestPath,
      manifest: null,
      index: null,
      errors,
    };
  }

  const indexPath = path.join(resolvedOutDir, 'index.json');
  if (!fs.existsSync(indexPath)) {
    errors.push(`Missing compiled index.json at ${indexPath}`);
    return {
      valid: false,
      dataOutDir: resolvedOutDir,
      manifestPath: resolvedManifestPath,
      manifest,
      index: null,
      errors,
    };
  }

  let index: CompiledSiteIndex | null = null;
  try {
    index = CompiledSiteIndexSchema.parse(
      JSON.parse(fs.readFileSync(indexPath, 'utf8')),
    );
  } catch (err) {
    errors.push(
      `Compiled index.json failed validation (${indexPath}): ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    return {
      valid: false,
      dataOutDir: resolvedOutDir,
      manifestPath: resolvedManifestPath,
      manifest,
      index: null,
      errors,
    };
  }

  const manifestIds = manifest.events.map((e) => e.eventId).sort(compareIds);
  const indexIds = index.events.map((e) => e.id).sort(compareIds);

  if (index.stats.totalEvents !== manifestIds.length) {
    errors.push(
      `index.json stats.totalEvents (${index.stats.totalEvents}) does not match manifest count (${manifestIds.length})`,
    );
  }

  if (manifestIds.length === 0) {
    const nonZeroStats = Object.entries(index.stats).filter(([, v]) => v !== 0);
    if (nonZeroStats.length > 0) {
      errors.push(
        `Empty manifest requires all 7 index.json stats to be 0, found: ${nonZeroStats
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')}`,
      );
    }
  }

  const manifestIdSet = new Set(manifestIds);
  const indexIdSet = new Set(indexIds);

  for (const id of indexIds) {
    if (!manifestIdSet.has(id)) {
      errors.push(`Compiled index.json contains unmanifested event "${id}"`);
    }
  }
  for (const id of manifestIds) {
    if (!indexIdSet.has(id)) {
      errors.push(`Compiled index.json is missing manifested event "${id}"`);
    }
  }

  const eventsDir = path.join(resolvedOutDir, 'events');
  const expectedFileNames = new Set(manifestIds.map((id) => `${id}.json`));

  if (fs.existsSync(eventsDir)) {
    const diskEntries = fs
      .readdirSync(eventsDir, { withFileTypes: true })
      .filter((entry) => !entry.name.startsWith('.'));

    for (const entry of diskEntries) {
      if (!entry.isFile() || !expectedFileNames.has(entry.name)) {
        errors.push(
          `Unexpected compiled artifact in ${eventsDir}: ${entry.name}`,
        );
      }
    }
  } else if (manifestIds.length > 0) {
    errors.push(`Missing compiled events directory at ${eventsDir}`);
  }

  for (const id of manifestIds) {
    const eventJsonPath = path.join(eventsDir, `${id}.json`);
    if (!fs.existsSync(eventJsonPath)) {
      errors.push(`Missing compiled event JSON: ${eventJsonPath}`);
      continue;
    }
    try {
      const compiled = CompiledEventSchema.parse(
        JSON.parse(fs.readFileSync(eventJsonPath, 'utf8')),
      );
      if (compiled.event.id !== id) {
        errors.push(
          `Compiled event JSON "${eventJsonPath}" has mismatched event.id "${compiled.event.id}"`,
        );
      }
    } catch (err) {
      errors.push(
        `Compiled event JSON failed validation (${eventJsonPath}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    dataOutDir: resolvedOutDir,
    manifestPath: resolvedManifestPath,
    manifest,
    index,
    errors,
  };
}
