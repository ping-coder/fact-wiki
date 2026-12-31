import fs from 'node:fs';
import path from 'node:path';
import type { EventDiffReport } from '@factwiki/schema';
import {
  compareIds,
  diffEvaluations,
  formatDiffMarkdown,
} from '@factwiki/engine';
import { loadEventsFromDirOrRef } from '../loader.js';

export interface DiffOptions {
  base: string;
  head: string;
  repoRoot: string;
  format?: 'markdown' | 'json';
  outputFile?: string;
}

export interface DiffCommandResult {
  reports: EventDiffReport[];
  markdown: string;
  output: string;
}

/**
 * Compute an Epistemic Blast-Radius Diff between two event directories or git refs
 * and produce a rich Markdown PR report (or JSON when format === 'json').
 */
export function runDiff(options: DiffOptions): DiffCommandResult {
  const baseEvents = loadEventsFromDirOrRef(options.base, options.repoRoot);
  const headEvents = loadEventsFromDirOrRef(options.head, options.repoRoot);

  const allEventIds = [
    ...new Set([...baseEvents.keys(), ...headEvents.keys()]),
  ].sort(compareIds);

  const reports: EventDiffReport[] = [];
  for (const eventId of allEventIds) {
    const baseEv = baseEvents.get(eventId) ?? null;
    const headEv = headEvents.get(eventId) ?? null;
    if (baseEv === null && headEv === null) continue;
    reports.push(diffEvaluations(baseEv, headEv));
  }

  const markdown = formatDiffMarkdown(reports);
  const output =
    options.format === 'json'
      ? JSON.stringify(reports, null, 2) + '\n'
      : markdown;

  if (options.outputFile) {
    const resolvedOut = path.resolve(options.outputFile);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
    fs.writeFileSync(resolvedOut, output, 'utf8');
  }

  return { reports, markdown, output };
}
