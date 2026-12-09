/**
 * Plain-language change summary: what changed between two published revisions of a collection,
 * written so BA, PO and new members can follow API changes sprint by sprint.
 * Uses the same request matching as partial updates (merge.ts).
 */
import type { CollectionDocument } from './collections.ts';
import { previewUpdate, type RequestRef } from './merge.ts';

export interface ChangeSummary {
  added: string[];
  changed: string[];
  removed: string[];
  /** Shared settings (collection or folder auth, scripts, variables) that changed. */
  shared: string[];
}

const label = (request: RequestRef) =>
  `${request.method} ${[...request.folder, request.name].join(' / ')}`;

export function summarizeChange(before: CollectionDocument, after: CollectionDocument): ChangeSummary {
  const preview = previewUpdate(before, after);
  return {
    added: preview.added.map(label),
    changed: [
      ...preview.changed.map(entry => `${label(entry.incoming)}: ${entry.parts.join(', ')}`),
      // Not matched for certain, such as a renamed or moved request. Shown as a change, never hidden.
      ...preview.uncertain.map(entry => `${label(entry.incoming)}: renamed, moved or duplicated`),
    ],
    removed: preview.missing.map(label),
    shared: preview.shared,
  };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** One line, such as "2 requests added, 1 changed, 1 removed; shared settings changed". */
export function describeChange(summary: ChangeSummary): string {
  const parts: string[] = [];
  if (summary.added.length) parts.push(`${plural(summary.added.length, 'request')} added`);
  if (summary.changed.length) parts.push(`${parts.length ? summary.changed.length : plural(summary.changed.length, 'request')} changed`);
  if (summary.removed.length) parts.push(`${parts.length ? summary.removed.length : plural(summary.removed.length, 'request')} removed`);
  let text = parts.length ? parts.join(', ') : 'No request changes';
  if (summary.shared.length) text += '; shared settings changed';
  return text;
}
