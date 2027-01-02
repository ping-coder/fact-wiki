import type { ValidationResult } from '@factwiki/schema';
import { validateGraphInvariants } from '@factwiki/engine';
import {
  loadAllEventsFromDir,
  type EventLoadFailure,
  type LoadedEventRecord,
} from '../loader.js';
import {
  validatePublishedManifest,
  type ManifestValidationResult,
} from '../manifest.js';
import {
  validateCorpusMetadata,
  type CorpusMetaValidationResult,
} from '../corpusMeta.js';

export interface ValidateOptions {
  dataDir: string;
  allowEmpty?: boolean;
  manifestPath?: string;
  figuresPath?: string;
  curationPath?: string;
}

export interface ValidateCommandResult {
  valid: boolean;
  dataDir: string;
  loaded: LoadedEventRecord[];
  loadFailures: EventLoadFailure[];
  results: ValidationResult[];
  manifestValidation: ManifestValidationResult | null;
  corpusMetaValidation: CorpusMetaValidationResult;
  totalCheckedEvidence: number;
  totalVerifiedRefutationPairs: number;
  summaryLines: string[];
}

/**
 * Validate all event YAML bundles in `dataDir`:
 * 1. Zod schema strict validation across all 7 YAML files per event
 * 2. Directory-name == event.id match
 * 3. Full graph integrity invariants (DAG cycle check, ID uniqueness, referential
 *    integrity, edge layering, zero orphan claims, zero dead-end evidence, non-empty
 *    falsificationCriteria, non-zero positive baseline)
 * 4. Strict Refutation Impact Test across every non-refuted evidence node
 */
export function runValidate(options: ValidateOptions): ValidateCommandResult {
  const { loaded, failures } = loadAllEventsFromDir(options.dataDir);
  const results: ValidationResult[] = [];
  const summaryLines: string[] = [];

  let totalCheckedEvidence = 0;
  let totalVerifiedRefutationPairs = 0;
  let hasErrors = failures.length > 0;
  const allowEmpty = options.allowEmpty ?? true;

  if (loaded.length === 0 && failures.length === 0) {
    if (!allowEmpty) {
      hasErrors = true;
      summaryLines.push(
        `❌ No event directories found in ${options.dataDir}`,
      );
    } else {
      summaryLines.push(
        `ℹ️ 0 event(s) in ${options.dataDir} (empty corpus verified).`,
      );
    }
  }

  for (const failure of failures) {
    summaryLines.push(`❌ [SCHEMA] ${failure.eventDirName}:`);
    for (const err of failure.errors) {
      summaryLines.push(`   - ${err}`);
    }
  }

  for (const record of loaded) {
    const res = validateGraphInvariants(record.event, record.eventDirName);
    results.push(res);
    totalCheckedEvidence += res.checkedEvidenceCount;
    totalVerifiedRefutationPairs += res.verifiedRefutationPairs;

    if (res.valid) {
      summaryLines.push(
        `✅ ${record.event.event.id} (${record.event.event.title}) — ` +
          `${record.event.sources.length} sources, ` +
          `${record.event.evidence.length} evidence, ` +
          `${record.event.claims.length} claims, ` +
          `${record.event.arguments.length} arguments | ` +
          `strict impact verified: ${res.checkedEvidenceCount} evidence -> ${res.verifiedRefutationPairs} reachable pairs`,
      );
    } else {
      hasErrors = true;
      summaryLines.push(
        `❌ [GRAPH] ${record.event.event.id} (${res.errors.length} error(s)):`,
      );
      for (const issue of res.errors) {
        const pathSuffix = issue.path ? ` [path: ${issue.path.join(' -> ')}]` : '';
        summaryLines.push(
          `   - [${issue.code}] ${issue.message}${pathSuffix}`,
        );
      }
    }
  }

  let manifestValidation: ManifestValidationResult | null = null;
  if (options.manifestPath) {
    manifestValidation = validatePublishedManifest({
      dataDir: options.dataDir,
      manifestPath: options.manifestPath,
    });
    if (manifestValidation.valid) {
      summaryLines.push(
        `✅ [MANIFEST] ${manifestValidation.manifestPath} — ` +
          `${manifestValidation.manifest?.events.length ?? 0} signed-off event(s) verified (7-YAML + SHA-256 100% match).`,
      );
    } else {
      hasErrors = true;
      summaryLines.push(
        `❌ [MANIFEST] ${manifestValidation.manifestPath} (${manifestValidation.errors.length} error(s)):`,
      );
      for (const issue of manifestValidation.errors) {
        summaryLines.push(`   - [${issue.code}] ${issue.message}`);
      }
    }
  }

  const corpusMetaValidation = validateCorpusMetadata({
    dataDir: options.dataDir,
    loaded,
    figuresPath: options.figuresPath,
    curationPath: options.curationPath,
  });

  if (!corpusMetaValidation.valid) {
    hasErrors = true;
    summaryLines.push(
      `❌ [CORPUS META] (${corpusMetaValidation.errors.length} error(s)):`,
    );
    for (const issue of corpusMetaValidation.errors) {
      summaryLines.push(`   - [${issue.code}] ${issue.message}`);
    }
  } else if (
    corpusMetaValidation.figuresPath ||
    corpusMetaValidation.curationPath
  ) {
    const parts: string[] = [];
    if (corpusMetaValidation.figuresRegistry) {
      parts.push(
        `figures.yaml (${corpusMetaValidation.figuresRegistry.figures.length} entries)`,
      );
    }
    if (corpusMetaValidation.curationConfig) {
      parts.push(
        `curation.yaml (${corpusMetaValidation.curationConfig.featuredEventIds.length} featured)`,
      );
    }
    summaryLines.push(`✅ [CORPUS META] ${parts.join(', ')} verified.`);
  }

  for (const warn of corpusMetaValidation.warnings) {
    summaryLines.push(`⚠️ [CORPUS META] [${warn.code}] ${warn.message}`);
  }

  return {
    valid: !hasErrors,
    dataDir: options.dataDir,
    loaded,
    loadFailures: failures,
    results,
    manifestValidation,
    corpusMetaValidation,
    totalCheckedEvidence,
    totalVerifiedRefutationPairs,
    summaryLines,
  };
}
