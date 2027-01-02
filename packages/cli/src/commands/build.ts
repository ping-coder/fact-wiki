import fs from 'node:fs';
import path from 'node:path';
import {
  CHRONICLE_SCHEMA_VERSION,
  CompiledChronicleSchema,
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  EventCategorySchema,
  EventEraSchema,
  FIGURE_ROLE_RANK,
  SITE_INDEX_SCHEMA_VERSION,
  TMS_CONSTANTS,
  compareChronicleSortKeys,
  inferTimelineScope,
  parseTimelineSortKeyYear,
  sortEventFigureRefs,
  type CompiledChronicle,
  type CompiledChronicleEntry,
  type CompiledEvent,
  type CompiledEventSummary,
  type CompiledFigureSummary,
  type CompiledSiteIndex,
  type CompiledYearStat,
  type EventCategory,
  type EventEra,
  type FigureRole,
  type PublishedManifest,
  type PublishedManifestEntry,
  type TopKeystoneSummary,
} from '@factwiki/schema';
import {
  compareIds,
  computeFragilityMatrix,
  evaluateEvent,
  topologicalSortEvent,
} from '@factwiki/engine';
import { computeEventHotness } from '../hotness.js';
import { computeEventContentSha256, loadPublishedManifest } from '../manifest.js';
import { runValidate, type ValidateCommandResult } from './validate.js';

export interface BuildOptions {
  dataDir: string;
  outDir: string;
  generatedAt?: string;
  allowEmpty?: boolean;
  manifestPath?: string;
  previewManifestPath?: string;
  figuresPath?: string;
  curationPath?: string;
}

export interface BuildCommandResult {
  success: boolean;
  validation: ValidateCommandResult;
  index: CompiledSiteIndex | null;
  chronicle: CompiledChronicle | null;
  events: CompiledEvent[];
  writtenFiles: string[];
}

const ERA_ORDER = EventEraSchema.options;
const CATEGORY_ORDER = EventCategorySchema.options;

function pickModalEra(eras: readonly EventEra[]): EventEra {
  if (eras.length === 0) return 'modern';
  const counts = new Map<EventEra, number>();
  for (const e of eras) {
    counts.set(e, (counts.get(e) ?? 0) + 1);
  }
  let bestEra: EventEra = eras[0]!;
  let bestCount = -1;
  for (const candidate of ERA_ORDER) {
    const count = counts.get(candidate) ?? 0;
    if (count > bestCount) {
      bestCount = count;
      bestEra = candidate;
    }
  }
  return bestEra;
}

/**
 * Validate all events in `dataDir`, precompute baseline evaluations & fragility matrices,
 * and compile schema-verified static JSON bundles to `<outDir>/index.json`,
 * `<outDir>/chronicle.json`, and `<outDir>/events/<id>.json`.
 */
export function runBuild(options: BuildOptions): BuildCommandResult {
  if (options.manifestPath && options.previewManifestPath) {
    throw new Error(
      'Cannot specify both --manifest and --preview-manifest simultaneously',
    );
  }

  let previewManifest: PublishedManifest | null = null;
  if (options.previewManifestPath) {
    previewManifest = loadPublishedManifest(options.previewManifestPath);
  }

  const validation = runValidate({
    dataDir: options.dataDir,
    allowEmpty: options.allowEmpty ?? true,
    manifestPath: options.manifestPath,
    figuresPath: options.figuresPath,
    curationPath: options.curationPath,
  });
  if (!validation.valid) {
    return {
      success: false,
      validation,
      index: null,
      chronicle: null,
      events: [],
      writtenFiles: [],
    };
  }

  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const outDir = path.resolve(options.outDir);
  const eventsOutDir = path.join(outDir, 'events');
  fs.mkdirSync(eventsOutDir, { recursive: true });

  const publishedManifestById = new Map<string, PublishedManifestEntry>(
    (validation.manifestValidation?.manifest?.events ?? []).map((e) => [
      e.eventId,
      e,
    ]),
  );
  const previewManifestById = new Map<string, PublishedManifestEntry>(
    (previewManifest?.events ?? []).map((e) => [e.eventId, e]),
  );

  const curationConfig = validation.corpusMetaValidation.curationConfig;
  const featuredEventRankMap = new Map<string, number>(
    (curationConfig?.featuredEventIds ?? []).map((id, idx) => [id, idx]),
  );
  const featuredFigureRankMap = new Map<string, number>(
    (curationConfig?.featuredFigureIds ?? []).map((id, idx) => [id, idx]),
  );

  const registryById = new Map(
    (validation.corpusMetaValidation.figuresRegistry?.figures ?? []).map(
      (f) => [f.id, f] as const,
    ),
  );

  // Sort events chronologically by startYear asc, then id asc for deterministic index order
  const sortedRecords = [...validation.loaded].sort(
    (a, b) =>
      a.event.event.startYear - b.event.event.startYear ||
      compareIds(a.event.event.id, b.event.event.id),
  );

  const compiledEvents: CompiledEvent[] = [];
  const summaries: CompiledEventSummary[] = [];
  const chronicleEntries: CompiledChronicleEntry[] = [];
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

    // Resolve publishedAt / revision / isPreviewDraft
    let publishedAt: string | undefined;
    let revision: number | undefined;
    let isPreviewDraft = false;

    if (options.manifestPath) {
      const manifestEntry = publishedManifestById.get(meta.id);
      if (manifestEntry) {
        publishedAt = manifestEntry.approvedAt;
        revision = manifestEntry.revision;
      }
    } else if (previewManifest) {
      const previewEntry = previewManifestById.get(meta.id);
      let matchedPublished = false;
      if (previewEntry) {
        try {
          const actualSha = computeEventContentSha256(record.dirPath);
          if (actualSha === previewEntry.contentSha256) {
            matchedPublished = true;
          }
        } catch {
          matchedPublished = false;
        }
      }
      if (matchedPublished && previewEntry) {
        publishedAt = previewEntry.approvedAt;
        revision = previewEntry.revision;
        isPreviewDraft = false;
      } else {
        isPreviewDraft = true;
      }
    }

    // Resolve sorted figures & build chronicle entries + coreYears
    const sortedFigures = sortEventFigureRefs(meta.figures ?? []);
    const inheritedFigureIds = sortedFigures.map((f) => f.id);
    const coreYearsSet = new Set<number>([meta.startYear]);

    for (const tl of evData.timeline) {
      const resolvedYear = tl.year ?? parseTimelineSortKeyYear(tl.sortKey);
      if (resolvedYear === null) {
        throw new Error(
          `Timeline entry "${tl.id}" in event "${meta.id}" has unparseable year`,
        );
      }
      const scope = inferTimelineScope(tl, resolvedYear, meta);
      if (scope === 'core') {
        coreYearsSet.add(resolvedYear);
      }

      const figuresInherited = tl.figureIds === undefined;
      const figureIds = figuresInherited ? inheritedFigureIds : tl.figureIds!;

      chronicleEntries.push({
        eventId: meta.id,
        eventTitle: meta.title,
        eventCategory: meta.category,
        eventEra: meta.era,
        entryId: tl.id,
        year: resolvedYear,
        sortKey: tl.sortKey,
        dateDisplay: tl.dateDisplay,
        title: tl.title,
        summary: tl.summary,
        phase: tl.phase,
        scope,
        evidenceCount: tl.evidenceIds.length,
        claimIds: tl.claimIds,
        figureIds,
        figuresInherited,
      });
    }

    const coreYears = Array.from(coreYearsSet).sort((a, b) => a - b);

    const featuredRank = featuredEventRankMap.get(meta.id);
    const featured = featuredRank !== undefined;

    const hotness = computeEventHotness({
      eventData: evData,
      baseline,
      topKeystone,
      conclusionCount: layers.conclusionIds.length,
      generatedAt,
      publishedAt,
      isPreviewDraft,
      featured,
    });

    const contradictsCount = evData.arguments.filter(
      (a) => a.relation === 'contradicts',
    ).length;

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
      ...(publishedAt !== undefined ? { publishedAt } : {}),
      ...(revision !== undefined ? { revision } : {}),
      isPreviewDraft,
      featured,
      ...(featuredRank !== undefined ? { featuredRank } : {}),
      hotnessScore: hotness.hotnessScore,
      hotnessBreakdown: hotness.hotnessBreakdown,
      hotReasonKind: hotness.hotReasonKind,
      hotReason: hotness.hotReason,
      figures: sortedFigures,
      coreYears,
      counts: {
        sources: evData.sources.length,
        evidence: evData.evidence.length,
        subClaims: layers.subClaimIds.length,
        conclusions: layers.conclusionIds.length,
        arguments: evData.arguments.length,
        keystones: eventKeystones,
        perspectives: evData.perspectives.length,
        timeline: evData.timeline.length,
        contradicts: contradictsCount,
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
    if (
      existingFile.endsWith('.json') &&
      !activeEventFileNames.has(existingFile)
    ) {
      fs.unlinkSync(path.join(eventsOutDir, existingFile));
    }
  }

  // Pre-sort chronicle entries deterministically (handles BCE negative years accurately)
  chronicleEntries.sort(compareChronicleSortKeys);

  const chronicle = CompiledChronicleSchema.parse({
    schemaVersion: CHRONICLE_SCHEMA_VERSION,
    generatedAt,
    entries: chronicleEntries,
  });

  // Aggregate active figures (ONLY figures referenced by >= 1 event; omit orphans)
  interface FigureAccumulator {
    id: string;
    name: string;
    protagonistEventCount: number;
    keyParticipantEventCount: number;
    mentionedEventCount: number;
    totalEventCount: number;
    minYear: number;
    maxYear: number;
    eras: EventEra[];
    refs: Array<{
      eventId: string;
      role: FigureRole;
      hotnessScore: number;
      startYear: number;
    }>;
  }

  const figureAccMap = new Map<string, FigureAccumulator>();
  for (const ev of summaries) {
    const evMinCore = ev.coreYears[0] ?? ev.startYear;
    const evMaxCore = ev.coreYears[ev.coreYears.length - 1] ?? ev.startYear;
    for (const fig of ev.figures) {
      let acc = figureAccMap.get(fig.id);
      if (!acc) {
        acc = {
          id: fig.id,
          name: fig.name,
          protagonistEventCount: 0,
          keyParticipantEventCount: 0,
          mentionedEventCount: 0,
          totalEventCount: 0,
          minYear: evMinCore,
          maxYear: evMaxCore,
          eras: [],
          refs: [],
        };
        figureAccMap.set(fig.id, acc);
      }
      acc.totalEventCount += 1;
      if (fig.role === 'protagonist') acc.protagonistEventCount += 1;
      else if (fig.role === 'key_participant') acc.keyParticipantEventCount += 1;
      else acc.mentionedEventCount += 1;

      if (evMinCore < acc.minYear) acc.minYear = evMinCore;
      if (evMaxCore > acc.maxYear) acc.maxYear = evMaxCore;
      acc.eras.push(ev.era);
      acc.refs.push({
        eventId: ev.id,
        role: fig.role,
        hotnessScore: ev.hotnessScore,
        startYear: ev.startYear,
      });
    }
  }

  const compiledFigures: CompiledFigureSummary[] = Array.from(
    figureAccMap.values(),
  ).map((acc) => {
    const reg = registryById.get(acc.id);
    const featuredRank = featuredFigureRankMap.get(acc.id);
    const sampleEventIds = [...acc.refs]
      .sort(
        (a, b) =>
          FIGURE_ROLE_RANK[a.role] - FIGURE_ROLE_RANK[b.role] ||
          b.hotnessScore - a.hotnessScore ||
          a.startYear - b.startYear ||
          compareIds(a.eventId, b.eventId),
      )
      .slice(0, 2)
      .map((r) => r.eventId);

    return {
      id: acc.id,
      name: reg?.name ?? acc.name,
      aliases: reg?.aliases ?? [],
      ...(reg?.birthYear !== undefined ? { birthYear: reg.birthYear } : {}),
      ...(reg?.deathYear !== undefined ? { deathYear: reg.deathYear } : {}),
      ...(reg?.birthDisplay !== undefined
        ? { birthDisplay: reg.birthDisplay }
        : {}),
      ...(reg?.deathDisplay !== undefined
        ? { deathDisplay: reg.deathDisplay }
        : {}),
      era: reg?.era ?? pickModalEra(acc.eras),
      ...(reg?.eraLabel !== undefined ? { eraLabel: reg.eraLabel } : {}),
      domains: reg?.domains ?? [],
      ...(reg?.briefBio !== undefined ? { briefBio: reg.briefBio } : {}),
      ...(reg?.lifeStages !== undefined ? { lifeStages: reg.lifeStages } : {}),
      isRegistered: Boolean(reg),
      featured: featuredRank !== undefined,
      ...(featuredRank !== undefined ? { featuredRank } : {}),
      protagonistEventCount: acc.protagonistEventCount,
      keyParticipantEventCount: acc.keyParticipantEventCount,
      mentionedEventCount: acc.mentionedEventCount,
      totalEventCount: acc.totalEventCount,
      startYear: acc.minYear,
      endYear: acc.maxYear,
      sampleEventIds,
    };
  });

  compiledFigures.sort(
    (a, b) =>
      (a.featuredRank ?? Infinity) - (b.featuredRank ?? Infinity) ||
      b.protagonistEventCount - a.protagonistEventCount ||
      b.totalEventCount - a.totalEventCount ||
      compareIds(a.id, b.id),
  );

  // Build yearStats for all years having core events or chronicle nodes
  const candidateYearsSet = new Set<number>();
  for (const ev of summaries) {
    for (const y of ev.coreYears) candidateYearsSet.add(y);
  }
  for (const entry of chronicleEntries) {
    candidateYearsSet.add(entry.year);
  }

  const chronicleByYear = new Map<number, CompiledChronicleEntry[]>();
  for (const entry of chronicleEntries) {
    const list = chronicleByYear.get(entry.year) ?? [];
    list.push(entry);
    chronicleByYear.set(entry.year, list);
  }

  const candidateYears = Array.from(candidateYearsSet).sort((a, b) => a - b);
  const yearStats: CompiledYearStat[] = [];

  for (const year of candidateYears) {
    const coreEvents = summaries.filter((ev) => ev.coreYears.includes(year));
    const spanEvents = summaries.filter(
      (ev) =>
        ev.startYear < year &&
        (ev.endYear ?? ev.startYear) >= year &&
        !ev.coreYears.includes(year),
    );
    const entries = chronicleByYear.get(year) ?? [];

    let coreNodeCount = 0;
    let contextNodeCount = 0;
    let historiographyNodeCount = 0;
    for (const entry of entries) {
      if (entry.scope === 'core') coreNodeCount += 1;
      else if (entry.scope === 'context') contextNodeCount += 1;
      else historiographyNodeCount += 1;
    }

    if (
      coreEvents.length === 0 &&
      coreNodeCount === 0 &&
      contextNodeCount === 0 &&
      historiographyNodeCount === 0
    ) {
      continue;
    }

    const eraCandidates: EventEra[] =
      coreEvents.length > 0
        ? coreEvents.map((e) => e.era)
        : spanEvents.length > 0
          ? spanEvents.map((e) => e.era)
          : entries.map((e) => e.eventEra);

    const catSet = new Set<EventCategory>();
    if (coreEvents.length > 0) {
      for (const ev of coreEvents) catSet.add(ev.category);
    } else {
      for (const entry of entries) catSet.add(entry.eventCategory);
    }
    const categories = CATEGORY_ORDER.filter((c) => catSet.has(c));

    const figureIdSet = new Set<string>();
    for (const ev of coreEvents) {
      for (const fig of ev.figures) figureIdSet.add(fig.id);
    }
    const figureIds = Array.from(figureIdSet).sort(compareIds);

    yearStats.push({
      year,
      era: pickModalEra(eraCandidates),
      coreEventCount: coreEvents.length,
      spanEventCount: spanEvents.length,
      coreNodeCount,
      contextNodeCount,
      historiographyNodeCount,
      categories,
      figureIds,
    });
  }

  const yearRange =
    summaries.length === 0
      ? null
      : {
          minYear: Math.min(...summaries.map((e) => e.startYear)),
          maxYear: Math.max(...summaries.map((e) => e.endYear ?? e.startYear)),
        };

  const index = CompiledSiteIndexSchema.parse({
    schemaVersion: SITE_INDEX_SCHEMA_VERSION,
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
      totalFigures: compiledFigures.length,
    },
    yearRange,
    events: summaries,
    figures: compiledFigures,
    yearStats,
  });

  const chronicleJsonPath = path.join(outDir, 'chronicle.json');
  fs.writeFileSync(
    chronicleJsonPath,
    JSON.stringify(chronicle, null, 2) + '\n',
    'utf8',
  );
  writtenFiles.push(chronicleJsonPath);

  const indexJsonPath = path.join(outDir, 'index.json');
  fs.writeFileSync(indexJsonPath, JSON.stringify(index, null, 2) + '\n', 'utf8');
  writtenFiles.push(indexJsonPath);

  return {
    success: true,
    validation,
    index,
    chronicle,
    events: compiledEvents,
    writtenFiles,
  };
}
