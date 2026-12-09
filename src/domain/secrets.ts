/**
 * MVP-21: remove secret values from a Postman collection before it is stored.
 *
 * Covered: auth settings at every level, request and example headers, collection variables,
 * query parameters (in the structured list and in the raw URL), and passwords in URLs.
 * Not covered: secrets typed into request or response bodies and scripts. Those are left as they are.
 *
 * Values that are only a variable reference, such as {{token}} or "Bearer {{token}}", are kept,
 * because they are not secrets themselves.
 */

type Json = unknown;
type Entry = { key?: unknown; value?: unknown; disabled?: unknown };

export const SECRET_NAME = /(secret|token|pass(word|wd)?|pwd|credential|private[-_]?key|auth[-_]?key|access[-_]?key|api[-_]?key|apikey|session|cookie|signature)/i;
const SECRET_HEADER = /^(authorization|proxy-authorization|cookie|x-api-key|x-auth-token)$/i;
const ONLY_VARIABLE = /^\s*(?:(?:bearer|basic|token|digest)\s+)?(?:\{\{[^{}]+\}\})?\s*$/i;

export interface ClearResult<T> {
  document: T;
  /** Human-readable places where a value was removed. Never contains the values. */
  cleared: string[];
}

const isObject = (value: Json): value is Record<string, Json> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function holdsSecret(value: unknown): boolean {
  if (typeof value === 'number') return true;
  return typeof value === 'string' && !ONLY_VARIABLE.test(value);
}

function cleanRawUrl(raw: string, onClear: (what: string) => void): string {
  let result = raw.replace(/(\/\/[^/:@\s?#]+):([^@/\s?#]+)@/, (match, user: string, password: string) => {
    if (!holdsSecret(password)) return match;
    onClear('password in URL');
    return `${user}:@`;
  });
  result = result.replace(/([?&])([^=&#]+)=([^&#]*)/g, (match, sep: string, name: string, value: string) => {
    if (!SECRET_NAME.test(name) || !holdsSecret(decodeURIComponentSafe(value))) return match;
    onClear(`query parameter ${name}`);
    return `${sep}${name}=`;
  });
  return result;
}

function decodeURIComponentSafe(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

export function clearSecrets<T>(input: T): ClearResult<T> {
  const document = structuredClone(input);
  const cleared = new Set<string>();

  function clearEntries(entries: Json, place: string, kind: string, isSecret: (key: string) => boolean) {
    if (!Array.isArray(entries)) return;
    for (const entry of entries as Entry[]) {
      if (!isObject(entry) || typeof entry.key !== 'string') continue;
      if (isSecret(entry.key) && holdsSecret(entry.value)) {
        entry.value = '';
        cleared.add(`${place}: ${kind} ${entry.key}`);
      }
    }
  }

  function clearAuth(auth: Json, place: string) {
    if (!isObject(auth) || typeof auth.type !== 'string') return;
    for (const [type, params] of Object.entries(auth)) {
      if (type === 'type') continue;
      clearEntries(params, place, `${type} auth`, key => SECRET_NAME.test(key) || (type === 'apikey' && key === 'value'));
    }
  }

  function visit(node: Json, place: string) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child, place);
      return;
    }
    if (!isObject(node)) return;
    const named = typeof node.name === 'string' && ('item' in node || 'request' in node || 'originalRequest' in node || 'code' in node);
    const here = named ? (place ? `${place} / ${node.name}` : String(node.name)) : place;

    if ('auth' in node) clearAuth(node.auth, here || 'collection');
    if ('header' in node) clearEntries(node.header, here, 'header', key => SECRET_HEADER.test(key) || SECRET_NAME.test(key));
    if ('variable' in node) clearEntries(node.variable, here || 'collection', 'variable', key => SECRET_NAME.test(key));
    if ('query' in node) clearEntries(node.query, here, 'query parameter', key => SECRET_NAME.test(key));
    if (typeof node.raw === 'string' && ('host' in node || 'path' in node || 'query' in node || 'protocol' in node)) {
      node.raw = cleanRawUrl(node.raw, what => cleared.add(`${here}: ${what}`));
    }
    for (const key of ['url', 'request'] as const) {
      if (typeof node[key] === 'string') node[key] = cleanRawUrl(node[key] as string, what => cleared.add(`${here}: ${what}`));
    }
    for (const [key, child] of Object.entries(node)) {
      if (key !== 'auth') visit(child, here);
    }
  }

  visit(document, '');
  return { document, cleared: [...cleared] };
}
