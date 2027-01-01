import fs from 'node:fs';
import path from 'node:path';
import {
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  TMS_CONSTANTS,
  type CompiledEvent,
  type CompiledEventSummary,
  type CompiledSiteIndex,
  type TopKeystoneSummary,
} from '@factwiki/schema';
import {
  compareIds,
  computeFragilityMatrix,
  evaluateEvent,
  topologicalSortEvent,
} from '@factwiki/engine';
import { runValidate, type ValidateCommandResult } from './validate.js';

export interface BuildOptions {
  dataDir: string;
  outDir: string;
  generatedAt?: string;
  allowEmpty?: boolean;
  manifestPath?: string;
}

export interface BuildCommandResult {
  success: boolean;
  validation: ValidateCommandResult;
  index: CompiledSiteIndex | null;
  events: CompiledEvent[];
  writtenFiles: string[];
}

/**
 * Validate all events in `dataDir`, precompute baseline evaluations & fragility matrices,
 * and compile schema-verified static JSON bundles to `<outDir>/index.json` and
 * `<outDir>/events/<id>.json`.
 */
export function runBuild(options: BuildOptions): BuildCommandResult {
  const validation = runValidate({
    dataDir: options.dataDir,
    allowEmpty: options.allowEmpty ?? true,
    manifestPath: options.manifestPath,
  });
  if (!validation.valid) {
    return {
      success: false,
      validation,
      index: null,
      events: [],
      writtenFiles: [],
    };
  }

  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const outDir = path.resolve(options.outDir);
  const eventsOutDir = path.join(outDir, 'events');
  fs.mkdirSync(eventsOutDir, { recursive: true });

  // Sort events chronologically by startYear asc, then id asc for deterministic index order
  const sortedRecords = [...validation.loaded].sort(
    (a, b) =>
      a.event.event.startYear - b.event.event.startYear ||
      compareIds(a.event.event.id, b.event.event.id),
  );

  const compiledEvents: CompiledEvent[] = [];
  const summaries: CompiledEventSummary[] = [];
  const writtenFiles: string[] = [];

  let totalSources = 0;
  let totalEvidence = 0;
  let totalSubClaims = 0;
  let totalConclusions = 0;
  let totalArguments = 0;
  let totalKeystones = 0;

  for (const record of sortedRecords) {
    const evData = record.event;
    const { order } = topologicalSortEvent(evData);
    const baseline = evaluateEvent(evData);
    const fragility = computeFragilityMatrix(evData);

    const evidenceIdSet = new Set(evData.evidence.map((e) => e.id));
    const subClaimIdSet = new Set(
      evData.claims.filter((c) => c.layer === 'sub_claim').map((c) => c.id),
    );
    const conclusionIdSet = new Set(
      evData.claims.filter((c) => c.layer === 'conclusion').map((c) => c.id),
    );

    const layers = {
      evidenceIds: order.filter((id) => evidenceIdSet.has(id)),
      subClaimIds: order.filter((id) => subClaimIdSet.has(id)),
      conclusionIds: order.filter((id) => conclusionIdSet.has(id)),
    };

    const compiledEvent = CompiledEventSchema.parse({
      schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
      generatedAt,
      event: evData.event,
      sources: evData.sources,
      evidence: evData.evidence,
      claims: evData.claims,
      arguments: evData.arguments,
      timeline: evData.timeline,
      perspectives: evData.perspectives,
      baseline,
      fragility,
      topologicalOrder: order,
      layers,
    });

    compiledEvents.push(compiledEvent);

    const eventKeystones = Object.values(fragility.byEvidence).filter(
      (b) => b.isKeystone,
    ).length;

    const evidenceById = new Map(evData.evidence.map((e) => [e.id, e]));
    let topKeystone: TopKeystoneSummary | null = null;
    if (fragility.mostLethalEvidenceId) {
      const topEv = evidenceById.get(fragility.mostLethalEvidenceId);
      const topBlast = fragility.byEvidence[fragility.mostLethalEvidenceId];
      if (topEv && topBlast) {
        topKeystone = {
          evidenceId: topEv.id,
          title: topEv.title,
          affectedConclusions: topBlast.affectedConclusionIds.length,
          collapsedConclusions: topBlast.collapsedConclusionIds.length,
          maxConfidenceDrop: topBlast.maxConfidenceDrop,
        };
      }
    }

    const conclusionHighlights = evData.claims
      .filter((c) => c.layer === 'conclusion')
      .map((c) => {
        const st = baseline.claims[c.id];
        return {
          id: c.id,
          title: c.title,
          status: st?.status ?? 'collapsed',
          effectiveConfidence: st?.effectiveConfidence ?? 0,
        };
      });

    const meta = evData.event;
    const summaryObj: CompiledEventSummary = {
      id: meta.id,
      title: meta.title,
      subtitle: meta.subtitle,
      ...(meta.englishTitle !== undefined
        ? { englishTitle: meta.englishTitle }
        : {}),
      dateDisplay: meta.dateDisplay,
      startYear: meta.startYear,
      ...(meta.endYear !== undefined ? { endYear: meta.endYear } : {}),
      era: meta.era,
      ...(meta.eraLabel !== undefined ? { eraLabel: meta.eraLabel } : {}),
      region: meta.region,
      category: meta.category,
      summary: meta.summary,
      coreQuestion: meta.coreQuestion,
      tags: meta.tags,
      lastUpdated: meta.lastUpdated,
      counts: {
        sources: evData.sources.length,
        evidence: evData.evidence.length,
        subClaims: layers.subClaimIds.length,
        conclusions: layers.conclusionIds.length,
        arguments: evData.arguments.length,
        keystones: eventKeystones,
      },
      statusBreakdown: baseline.summary.conclusionStatusCounts,
      avgConclusionConfidence: baseline.summary.avgConclusionConfidence,
      conclusionHighlights,
      topKeystone,
    };

    summaries.push(summaryObj);

    totalSources += evData.sources.length;
    totalEvidence += evData.evidence.length;
    totalSubClaims += layers.subClaimIds.length;
    totalConclusions += layers.conclusionIds.length;
    totalArguments += evData.arguments.length;
    totalKeystones += eventKeystones;

    const eventJsonPath = path.join(eventsOutDir, `${meta.id}.json`);
    fs.writeFileSync(
      eventJsonPath,
      JSON.stringify(compiledEvent, null, 2) + '\n',
      'utf8',
    );
    writtenFiles.push(eventJsonPath);
  }

  // Remove stale event JSON files not belonging to current events
  const activeEventFileNames = new Set(
    compiledEvents.map((e) => `${e.event.id}.json`),
  );
  for (const existingFile of fs.readdirSync(eventsOutDir)) {
    if (existingFile.endsWith('.json') && !activeEventFileNames.has(existingFile)) {
      fs.unlinkSync(path.join(eventsOutDir, existingFile));
    }
  }

  const index = CompiledSiteIndexSchema.parse({
    schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
    generatedAt,
    repoUrl: TMS_CONSTANTS.REPO_URL,
    stats: {
      totalEvents: compiledEvents.length,
      totalSources,
      totalEvidence,
      totalSubClaims,
      totalConclusions,
      totalArguments,
      totalKeystones,
    },
    events: summaries,
  });

  const indexJsonPath = path.join(outDir, 'index.json');
  fs.writeFileSync(indexJsonPath, JSON.stringify(index, null, 2) + '\n', 'utf8');
  writtenFiles.push(indexJsonPath);

  return {
    success: true,
    validation,
    index,
    events: compiledEvents,
    writtenFiles,
  };
}
