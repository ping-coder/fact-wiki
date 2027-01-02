import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { ZodError } from 'zod';
import {
  CurationConfigFileSchema,
  FiguresRegistryFileSchema,
  parseTimelineSortKeyYear,
  type CurationConfigFile,
  type FiguresRegistryFile,
} from '@factwiki/schema';
import { compareIds } from '@factwiki/engine';
import type { LoadedEventRecord } from './loader.js';

export type CorpusMetaIssueCode =
  | 'FIGURES_SCHEMA_INVALID'
  | 'CURATION_SCHEMA_INVALID'
  | 'FIGURES_FILE_NOT_FOUND'
  | 'CURATION_FILE_NOT_FOUND'
  | 'FIGURE_NAME_CONFLICT'
  | 'TIMELINE_UNKNOWN_FIGURE_REF'
  | 'TIMELINE_UNPARSEABLE_YEAR'
  | 'CURATION_UNKNOWN_EVENT_REF'
  | 'CURATION_UNKNOWN_FIGURE_REF'
  | 'FIGURE_UNREGISTERED'
  | 'ORPHAN_FIGURE_REGISTRY_ENTRY';

export interface CorpusMetaIssue {
  code: CorpusMetaIssueCode;
  severity: 'error' | 'warning';
  message: string;
  eventId?: string;
  figureId?: string;
}

export interface CorpusMetaValidationResult {
  valid: boolean;
  figuresPath: string | null;
  curationPath: string | null;
  figuresRegistry: FiguresRegistryFile | null;
  curationConfig: CurationConfigFile | null;
  errors: CorpusMetaIssue[];
  warnings: CorpusMetaIssue[];
}

function formatZodIssues(err: ZodError): string {
  return err.issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? issue.path.join('.') : '<root>';
      return `[${loc}] ${issue.message}`;
    })
    .join('; ');
}

function resolveOptionalMetadataFile(
  dataDir: string,
  explicitPath: string | undefined,
  defaultFileName: string,
): { path: string | null; explicit: boolean; exists: boolean } {
  if (explicitPath !== undefined) {
    const resolved = path.resolve(explicitPath);
    return {
      path: resolved,
      explicit: true,
      exists: fs.existsSync(resolved) && fs.statSync(resolved).isFile(),
    };
  }
  const discovered = path.resolve(dataDir, '..', defaultFileName);
  if (fs.existsSync(discovered) && fs.statSync(discovered).isFile()) {
    return { path: discovered, explicit: false, exists: true };
  }
  return { path: null, explicit: false, exists: false };
}

/**
 * Load optional site-level `figures.yaml` and `curation.yaml` (explicit path or
 * sibling auto-discovery next to `dataDir`) and validate all 11 cross-event
 * metadata invariants defined in SDD §1.5.
 */
export function validateCorpusMetadata(options: {
  dataDir: string;
  loaded: readonly LoadedEventRecord[];
  figuresPath?: string;
  curationPath?: string;
}): CorpusMetaValidationResult {
  const errors: CorpusMetaIssue[] = [];
  const warnings: CorpusMetaIssue[] = [];

  const figuresFile = resolveOptionalMetadataFile(
    options.dataDir,
    options.figuresPath,
    'figures.yaml',
  );
  const curationFile = resolveOptionalMetadataFile(
    options.dataDir,
    options.curationPath,
    'curation.yaml',
  );

  let figuresRegistry: FiguresRegistryFile | null = null;
  if (figuresFile.explicit && !figuresFile.exists) {
    errors.push({
      code: 'FIGURES_FILE_NOT_FOUND',
      severity: 'error',
      message: `Explicitly specified figures file does not exist: ${figuresFile.path}`,
    });
  } else if (figuresFile.path && figuresFile.exists) {
    try {
      const parsed = parseYaml(fs.readFileSync(figuresFile.path, 'utf8'));
      figuresRegistry = FiguresRegistryFileSchema.parse(parsed);
    } catch (err) {
      const detail =
        err instanceof ZodError
          ? formatZodIssues(err)
          : err instanceof Error
            ? err.message
            : String(err);
      errors.push({
        code: 'FIGURES_SCHEMA_INVALID',
        severity: 'error',
        message: `Invalid figures registry (${figuresFile.path}): ${detail}`,
      });
    }
  }

  let curationConfig: CurationConfigFile | null = null;
  if (curationFile.explicit && !curationFile.exists) {
    errors.push({
      code: 'CURATION_FILE_NOT_FOUND',
      severity: 'error',
      message: `Explicitly specified curation file does not exist: ${curationFile.path}`,
    });
  } else if (curationFile.path && curationFile.exists) {
    try {
      const parsed = parseYaml(fs.readFileSync(curationFile.path, 'utf8'));
      curationConfig = CurationConfigFileSchema.parse(parsed);
    } catch (err) {
      const detail =
        err instanceof ZodError
          ? formatZodIssues(err)
          : err instanceof Error
            ? err.message
            : String(err);
      errors.push({
        code: 'CURATION_SCHEMA_INVALID',
        severity: 'error',
        message: `Invalid curation config (${curationFile.path}): ${detail}`,
      });
    }
  }

  const registryById = new Map(
    (figuresRegistry?.figures ?? []).map((f) => [f.id, f] as const),
  );

  // Track canonical figure names across loaded events to catch cross-event drift
  const seenFigureNames = new Map<string, { name: string; eventId: string }>();
  const activeFigureIds = new Set<string>();
  const loadedEventIds = new Set<string>();
  const unregisteredWarned = new Set<string>();

  const sortedLoaded = [...options.loaded].sort((a, b) =>
    compareIds(a.event.event.id, b.event.event.id),
  );

  for (const rec of sortedLoaded) {
    const ev = rec.event;
    const eventId = ev.event.id;
    loadedEventIds.add(eventId);

    const eventFigureIds = new Set<string>();
    for (const fig of ev.event.figures ?? []) {
      eventFigureIds.add(fig.id);
      activeFigureIds.add(fig.id);
      const trimmedName = fig.name.trim();

      const regEntry = registryById.get(fig.id);
      if (regEntry) {
        if (regEntry.name.trim() !== trimmedName) {
          errors.push({
            code: 'FIGURE_NAME_CONFLICT',
            severity: 'error',
            eventId,
            figureId: fig.id,
            message: `Figure "${fig.id}" name "${trimmedName}" in event "${eventId}" conflicts with figures.yaml name "${regEntry.name.trim()}"`,
          });
        }
      } else if (!unregisteredWarned.has(fig.id)) {
        unregisteredWarned.add(fig.id);
        warnings.push({
          code: 'FIGURE_UNREGISTERED',
          severity: 'warning',
          eventId,
          figureId: fig.id,
          message: `Figure "${fig.id}" ("${trimmedName}") referenced in "${eventId}" is not registered in figures.yaml (will synthesize minimal entry)`,
        });
      }

      const prev = seenFigureNames.get(fig.id);
      if (prev && prev.name !== trimmedName) {
        errors.push({
          code: 'FIGURE_NAME_CONFLICT',
          severity: 'error',
          eventId,
          figureId: fig.id,
          message: `Figure "${fig.id}" name "${trimmedName}" in event "${eventId}" conflicts with "${prev.name}" in event "${prev.eventId}"`,
        });
      } else if (!prev) {
        seenFigureNames.set(fig.id, { name: trimmedName, eventId });
      }
    }

    for (const tl of ev.timeline) {
      const resolvedYear = tl.year ?? parseTimelineSortKeyYear(tl.sortKey);
      if (resolvedYear === null) {
        errors.push({
          code: 'TIMELINE_UNPARSEABLE_YEAR',
          severity: 'error',
          eventId,
          message: `Timeline entry "${tl.id}" in event "${eventId}" has unparseable sortKey "${tl.sortKey}" and no explicit year`,
        });
      }

      if (tl.figureIds) {
        for (const fid of tl.figureIds) {
          if (!eventFigureIds.has(fid)) {
            errors.push({
              code: 'TIMELINE_UNKNOWN_FIGURE_REF',
              severity: 'error',
              eventId,
              figureId: fid,
              message: `Timeline entry "${tl.id}" in event "${eventId}" references figureId "${fid}" not declared in event.yaml figures`,
            });
          }
        }
      }
    }
  }

  // Detect orphan figures in figures.yaml (warning only; omitted from index.json)
  if (figuresRegistry) {
    for (const regFig of figuresRegistry.figures) {
      if (!activeFigureIds.has(regFig.id)) {
        warnings.push({
          code: 'ORPHAN_FIGURE_REGISTRY_ENTRY',
          severity: 'warning',
          figureId: regFig.id,
          message: `Figure "${regFig.id}" ("${regFig.name}") in figures.yaml is referenced by 0 events (will be omitted from index.json)`,
        });
      }
    }
  }

  // Validate curation references against active events & active figures
  if (curationConfig) {
    for (const evId of curationConfig.featuredEventIds) {
      if (!loadedEventIds.has(evId)) {
        errors.push({
          code: 'CURATION_UNKNOWN_EVENT_REF',
          severity: 'error',
          eventId: evId,
          message: `curation.yaml featuredEventIds references unknown event "${evId}"`,
        });
      }
    }
    for (const figId of curationConfig.featuredFigureIds ?? []) {
      if (!activeFigureIds.has(figId)) {
        errors.push({
          code: 'CURATION_UNKNOWN_FIGURE_REF',
          severity: 'error',
          figureId: figId,
          message: `curation.yaml featuredFigureIds references inactive or unknown figure "${figId}"`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    figuresPath: figuresFile.exists ? figuresFile.path : null,
    curationPath: curationFile.exists ? curationFile.path : null,
    figuresRegistry,
    curationConfig,
    errors,
    warnings,
  };
}
