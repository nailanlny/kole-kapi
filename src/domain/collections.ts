import Ajv from 'ajv-draft-04';
import schema from '../schemas/postman-collection-v2.1.json' with { type: 'json' };

export const MAX_COLLECTION_BYTES = 2 * 1024 * 1024;
export const COLLECTION_SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
type ObjectValue = Record<string, unknown>;
export type CollectionDocument = ObjectValue & { info: ObjectValue; item: ObjectValue[] };
const validate = new Ajv({ strict: false, validateFormats: false }).compile(schema);

/** No coercion, defaults, property removal, remote refs, or execution of uploaded scripts. */
export function parseCollection(text: string): CollectionDocument {
  if (Buffer.byteLength(text, 'utf8') > MAX_COLLECTION_BYTES) throw new Error('A collection can be at most 2 MB.');
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('The file is not valid JSON. Export it again from Postman.'); }
  const stack = [{ value, depth: 0 }];
  while (stack.length) {
    const entry = stack.pop()!;
    if (entry.depth > 64) throw new Error('The JSON is nested too deeply (at most 64 levels).');
    if (entry.value && typeof entry.value === 'object') {
      for (const child of Object.values(entry.value)) stack.push({ value: child, depth: entry.depth + 1 });
    }
  }
  if (!validate(value)) {
    const error = validate.errors?.[0];
    throw new Error(`Not a valid Postman collection: ${error?.instancePath || '/'} ${error?.message || ''}.`);
  }
  const collection = value as CollectionDocument;
  if (collection.info.schema !== COLLECTION_SCHEMA && collection.info.schema !== COLLECTION_SCHEMA.replace('https:', 'http:')) {
    throw new Error('Export the collection as Postman Collection v2.1.');
  }
  return collection;
}

/** The URL of a request item as people read it: the raw URL, or one built from its parts. */
export function requestUrl(request: unknown): string {
  const url = typeof request === 'string' ? request : (request as ObjectValue | undefined)?.url;
  if (typeof url === 'string') return url;
  if (!url || typeof url !== 'object') return '';
  const parts = url as ObjectValue;
  if (typeof parts.raw === 'string') return parts.raw;
  const host = Array.isArray(parts.host) ? parts.host.join('.') : parts.host || '';
  const path = Array.isArray(parts.path) ? parts.path.map(segment => typeof segment === 'string' ? segment : segment?.value || '').join('/') : parts.path || '';
  const query = Array.isArray(parts.query) ? parts.query.filter(parameter => !parameter.disabled)
    .map(parameter => `${parameter.key ?? ''}${parameter.value == null ? '' : `=${parameter.value}`}`).join('&') : '';
  return `${parts.protocol ? `${parts.protocol}://` : ''}${host}${parts.port ? `:${parts.port}` : ''}${path ? `/${path}` : ''}${query ? `?${query}` : ''}${parts.hash ? `#${parts.hash}` : ''}`;
}

export function requestMethod(request: unknown): string {
  return typeof request === 'string' ? 'GET' : String((request as ObjectValue | undefined)?.method || 'GET').toUpperCase();
}

export function requestSummaries(collection: CollectionDocument) {
  const result: { name: string; folder: string; method: string; url: string }[] = [];
  function visit(items: ObjectValue[], parents: string[]) {
    for (const item of items) {
      const name = typeof item.name === 'string' ? item.name : 'Untitled';
      if (Array.isArray(item.item)) { visit(item.item as ObjectValue[], [...parents, name]); continue; }
      result.push({ name, folder: parents.join(' / '), method: requestMethod(item.request), url: requestUrl(item.request) });
    }
  }
  visit(collection.item, []);
  return result;
}
