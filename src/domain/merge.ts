/**
 * Stage 2 (MVP-10 to MVP-13): preview and merge a partial update into the latest collection.
 *
 * Rules:
 * - Requests that are not in the upload are kept, unless the Editor removes them on purpose.
 * - A request is matched for certain when it has the same Postman id, or when exactly one request on
 *   each side has the same folder and name. Anything less certain is never applied silently:
 *   the Editor chooses "update this request" or "add as new".
 * - Changes to shared settings (collection and folder auth, scripts, variables) are listed for review.
 */
import { requestMethod, requestUrl, type CollectionDocument } from './collections.ts';

type Obj = Record<string, unknown>;

export interface RequestRef {
  /** Position in its document, such as "0.2.1". Stable for one revision. */
  key: string;
  folder: string[];
  name: string;
  method: string;
  url: string;
  id?: string;
}

export interface UpdatePreview {
  added: RequestRef[];
  changed: { incoming: RequestRef; existing: RequestRef; parts: string[] }[];
  unchanged: { incoming: RequestRef; existing: RequestRef }[];
  /** Uploaded requests the Editor must decide on. */
  uncertain: { incoming: RequestRef; candidates: RequestRef[] }[];
  /** Latest requests that are not in the upload. Kept unless chosen for removal. */
  missing: RequestRef[];
  /** Shared settings the upload changes. */
  shared: string[];
}

export interface Decisions {
  /** For each uncertain upload key: the existing key to update, or "new". */
  choices: Record<string, string>;
  /** Existing keys (from `missing`) to remove from the latest version. */
  remove: string[];
}

export class MergeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MergeError';
  }
}

const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isFolder = (item: Obj) => Array.isArray(item.item);
const nameOf = (item: Obj) => (typeof item.name === 'string' ? item.name : 'Untitled');

/** JSON with sorted keys, ignoring Postman's generated ids, so equal content compares equal. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) {
    return `{${Object.keys(value).filter(key => key !== 'id' && key !== '_postman_id').sort()
      .map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

interface Located extends RequestRef { item: Obj }

function collect(doc: CollectionDocument): Located[] {
  const result: Located[] = [];
  const visit = (items: unknown[], folder: string[], prefix: string) => items.forEach((child, index) => {
    if (!isObject(child)) return;
    const key = prefix ? `${prefix}.${index}` : String(index);
    if (isFolder(child)) return visit(child.item as unknown[], [...folder, nameOf(child)], key);
    result.push({
      key, folder, name: nameOf(child), method: requestMethod(child.request), url: requestUrl(child.request),
      id: typeof child.id === 'string' ? child.id : undefined, item: child,
    });
  });
  visit(doc.item, [], '');
  return result;
}

const ref = ({ item: _item, ...rest }: Located): RequestRef => rest;
const place = (request: { folder: string[]; name: string }) => [...request.folder, request.name].join('\u0000');
const route = (request: { method: string; url: string }) => `${request.method} ${request.url.trim().replace(/\/+$/, '').toLowerCase()}`;

function changedParts(before: Obj, after: Obj): string[] {
  const a = isObject(before.request) ? before.request : { url: before.request };
  const b = isObject(after.request) ? after.request : { url: after.request };
  const parts: string[] = [];
  if (requestMethod(before.request) !== requestMethod(after.request)) parts.push('method');
  if (!same(a.url, b.url)) parts.push('URL');
  if (!same(a.header, b.header)) parts.push('headers');
  if (!same(a.body, b.body)) parts.push('body');
  if (!same(a.auth, b.auth)) parts.push('auth');
  if (!same(a.description, b.description) || !same(before.description, after.description)) parts.push('description');
  if (!same(before.event, after.event)) parts.push('scripts');
  if (!same(before.response, after.response)) parts.push('examples');
  if (!parts.length) parts.push('other settings');
  return parts;
}

interface Matching {
  certain: Map<string, Located>;
  uncertain: { incoming: Located; candidates: Located[] }[];
  added: Located[];
}

function match(existing: Located[], incoming: Located[]): Matching {
  const certain = new Map<string, Located>();
  const uncertain: Matching['uncertain'] = [];
  const added: Located[] = [];
  const count = (list: Located[], keyOf: (request: Located) => string) => {
    const counts = new Map<string, number>();
    for (const request of list) counts.set(keyOf(request), (counts.get(keyOf(request)) ?? 0) + 1);
    return counts;
  };
  const existingIds = count(existing.filter(request => request.id), request => request.id!);
  const incomingIds = count(incoming.filter(request => request.id), request => request.id!);
  const existingPlaces = count(existing, place);
  const incomingPlaces = count(incoming, place);

  for (const request of incoming) {
    const byId = request.id && existingIds.get(request.id) === 1 && incomingIds.get(request.id) === 1
      ? existing.find(candidate => candidate.id === request.id) : undefined;
    if (byId) { certain.set(request.key, byId); continue; }
    const samePlace = existing.filter(candidate => place(candidate) === place(request));
    if (samePlace.length === 1 && existingPlaces.get(place(request)) === 1 && incomingPlaces.get(place(request)) === 1) {
      certain.set(request.key, samePlace[0]);
      continue;
    }
    const candidates = existing.filter(candidate =>
      place(candidate) === place(request) || candidate.name === request.name || route(candidate) === route(request));
    if (candidates.length) uncertain.push({ incoming: request, candidates });
    else added.push(request);
  }
  // Two uploaded requests can never update the same existing request.
  const used = new Map<string, number>();
  for (const target of certain.values()) used.set(target.key, (used.get(target.key) ?? 0) + 1);
  for (const [incomingKey, target] of [...certain]) {
    if (used.get(target.key)! > 1) {
      certain.delete(incomingKey);
      uncertain.push({ incoming: incoming.find(request => request.key === incomingKey)!, candidates: [target] });
    }
  }
  return { certain, uncertain, added };
}

/** Folders in `target` found by their name path. Returns the first match at each level. */
function findFolder(target: Obj, path: string[]): Obj | undefined {
  let current: Obj = target;
  for (const name of path) {
    const next = (current.item as unknown[]).find(child => isObject(child) && isFolder(child) && nameOf(child) === name);
    if (!isObject(next)) return undefined;
    current = next;
  }
  return current;
}

/** Applies shared setting changes from the upload to `target`, returning what changed. */
function applyShared(target: Obj, incoming: CollectionDocument): string[] {
  const changes: string[] = [];
  const settings = (into: Obj, from: Obj, label: string) => {
    for (const [key, name] of [['auth', 'auth'], ['event', 'scripts']] as const) {
      if (key in from && !same(into[key], from[key])) {
        into[key] = structuredClone(from[key]);
        changes.push(`${label}: ${name}`);
      }
    }
    if (Array.isArray(from.variable)) {
      const variables = Array.isArray(into.variable) ? into.variable as Obj[] : (into.variable = []) as Obj[];
      for (const variable of from.variable as Obj[]) {
        if (!isObject(variable) || typeof variable.key !== 'string') continue;
        const index = variables.findIndex(existing => isObject(existing) && existing.key === variable.key);
        if (index === -1) { variables.push(structuredClone(variable)); changes.push(`${label}: variable ${variable.key} added`); }
        else if (!same(variables[index], variable)) { variables[index] = structuredClone(variable); changes.push(`${label}: variable ${variable.key} changed`); }
      }
    }
  };
  settings(target, incoming, 'Collection');
  const visit = (items: unknown[], path: string[]) => {
    for (const child of items) {
      if (!isObject(child) || !isFolder(child)) continue;
      const folderPath = [...path, nameOf(child)];
      const existingFolder = findFolder(target, folderPath);
      if (existingFolder) settings(existingFolder, child, `Folder ${folderPath.join(' / ')}`);
      visit(child.item as unknown[], folderPath);
    }
  };
  visit(incoming.item, []);
  return changes;
}

export function previewUpdate(existingDoc: CollectionDocument, incomingDoc: CollectionDocument): UpdatePreview {
  const existing = collect(existingDoc);
  const incoming = collect(incomingDoc);
  const { certain, uncertain, added } = match(existing, incoming);
  const preview: UpdatePreview = { added: added.map(ref), changed: [], unchanged: [], uncertain: [], missing: [], shared: [] };
  for (const request of incoming) {
    const target = certain.get(request.key);
    if (!target) continue;
    if (same(target.item, request.item)) preview.unchanged.push({ incoming: ref(request), existing: ref(target) });
    else preview.changed.push({ incoming: ref(request), existing: ref(target), parts: changedParts(target.item, request.item) });
  }
  preview.uncertain = uncertain.map(entry => ({ incoming: ref(entry.incoming), candidates: entry.candidates.map(ref) }));
  const matched = new Set([...certain.values()].map(request => request.key));
  const possible = new Set(uncertain.flatMap(entry => entry.candidates.map(candidate => candidate.key)));
  preview.missing = existing.filter(request => !matched.has(request.key) && !possible.has(request.key)).map(ref);
  preview.shared = applyShared(structuredClone(existingDoc), incomingDoc);
  return preview;
}

/**
 * Builds the next revision. Throws MergeError when a decision is missing or not allowed,
 * so nothing uncertain is ever applied without a choice.
 */
export function applyUpdate(existingDoc: CollectionDocument, incomingDoc: CollectionDocument, decisions: Decisions): {
  document: CollectionDocument; summary: { added: number; updated: number; removed: number; unchanged: number };
} {
  const existing = collect(existingDoc);
  const incoming = collect(incomingDoc);
  const { certain, uncertain, added } = match(existing, incoming);
  const targets = new Map(certain);
  const toAdd = [...added];

  for (const { incoming: request, candidates } of uncertain) {
    const choice = decisions.choices[request.key];
    if (!choice) throw new MergeError(`Choose what to do with "${request.name}" before publishing.`);
    if (choice === 'new') { toAdd.push(request); continue; }
    const target = candidates.find(candidate => candidate.key === choice);
    if (!target) throw new MergeError(`The choice for "${request.name}" is not one of the suggested requests.`);
    targets.set(request.key, target);
  }
  const used = new Set<string>();
  for (const target of targets.values()) {
    if (used.has(target.key)) throw new MergeError(`"${target.name}" was chosen for more than one uploaded request. Choose one.`);
    used.add(target.key);
  }

  // Only requests that nothing in the upload updates can be removed.
  for (const key of decisions.remove) {
    if (used.has(key) || !existing.some(request => request.key === key)) {
      throw new MergeError('Only requests that are not in this upload can be removed.');
    }
  }

  // Work on a copy; locate the same requests in it by key.
  const document = structuredClone(existingDoc);
  const located = new Map(collect(document).map(request => [request.key, request.item]));
  const incomingByKey = new Map(incoming.map(request => [request.key, request]));

  let updated = 0;
  let unchanged = 0;
  for (const [incomingKey, target] of targets) {
    const into = located.get(target.key)!;
    const from = incomingByKey.get(incomingKey)!.item;
    if (same(into, from)) { unchanged++; continue; }
    const keepId = into.id;
    for (const key of Object.keys(into)) delete into[key];
    Object.assign(into, structuredClone(from));
    if (keepId !== undefined && into.id === undefined) into.id = keepId;
    updated++;
  }

  const removeItems = new Set(decisions.remove.map(key => located.get(key)));
  const prune = (items: unknown[]): unknown[] => items.filter(child => !removeItems.has(child as Obj)).map(child => {
    if (isObject(child) && isFolder(child)) child.item = prune(child.item as unknown[]);
    return child;
  });
  document.item = prune(document.item) as Obj[];

  for (const request of toAdd) {
    let folder: Obj = document;
    let source: Obj = incomingDoc;
    for (const name of request.folder) {
      const sourceFolder = (source.item as unknown[]).find(child => isObject(child) && isFolder(child) && nameOf(child) === name) as Obj;
      let next = (folder.item as unknown[]).find(child => isObject(child) && isFolder(child) && nameOf(child) === name) as Obj | undefined;
      if (!next) {
        const { item: _children, ...settings } = sourceFolder;
        next = { ...structuredClone(settings), item: [] };
        (folder.item as unknown[]).push(next);
      }
      folder = next;
      source = sourceFolder;
    }
    (folder.item as unknown[]).push(structuredClone(request.item));
  }

  applyShared(document, incomingDoc);
  return { document, summary: { added: toAdd.length, updated, removed: decisions.remove.length, unchanged } };
}
