/**
 * OpenAPI import: an OpenAPI 3.x file (JSON or YAML) becomes a Postman Collection v2.1 on upload,
 * so history, partial updates, change summaries and secret clearing work the same for both.
 *
 * - One request per operation, in a folder named after its first tag.
 * - Each request gets a stable id from its method and path, so a later upload of the same
 *   specification updates the same requests even when their summaries change.
 * - Only local references (#/...) are followed. Nothing is fetched and nothing is run.
 */
import { parse as parseYaml } from 'yaml';
import { COLLECTION_SCHEMA, MAX_COLLECTION_BYTES, parseCollection, type CollectionDocument } from './collections.ts';

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
const MAX_DEPTH = 8;

/** Reads a Postman collection or an OpenAPI 3.x file. Anything else is refused with a plain message. */
export function readCollectionUpload(text: string): { document: CollectionDocument; format: 'postman' | 'openapi' } {
  if (Buffer.byteLength(text, 'utf8') > MAX_COLLECTION_BYTES) throw new Error('A file can be at most 2 MB.');
  const clean = text.replace(/^﻿/, '');
  let value: unknown;
  try { value = JSON.parse(clean); }
  catch {
    try { value = parseYaml(clean, { maxAliasCount: 100, schema: 'core' }); }
    catch { throw new Error('The file is neither valid JSON nor valid YAML.'); }
  }
  if (isObject(value) && ('openapi' in value || 'swagger' in value)) {
    return { document: convertOpenApi(value), format: 'openapi' };
  }
  if (!clean.trimStart().startsWith('{')) throw new Error('The file is not valid JSON, and not an OpenAPI 3 specification in YAML.');
  return { document: parseCollection(clean), format: 'postman' };
}

export function convertOpenApi(spec: Obj): CollectionDocument {
  if (typeof spec.openapi !== 'string' || !spec.openapi.startsWith('3.')) {
    throw new Error('Only OpenAPI 3.x is supported. Convert Swagger 2.0 files to OpenAPI 3 first.');
  }
  const info = isObject(spec.info) ? spec.info : {};
  const paths = isObject(spec.paths) ? spec.paths : {};

  const resolve = (value: unknown): unknown => {
    let current = value;
    for (let hops = 0; isObject(current) && typeof current.$ref === 'string'; hops++) {
      if (hops > 20) throw new Error('The specification has a reference loop.');
      const ref = current.$ref;
      if (!ref.startsWith('#/')) throw new Error(`Only local references are supported (found "${ref}").`);
      current = ref.slice(2).split('/').map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'))
        .reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), spec);
      if (current === undefined) throw new Error(`The reference "${ref}" points to nothing.`);
    }
    return current;
  };

  /** A small example value built from a schema, used when the specification gives no example. */
  const sample = (schemaRef: unknown, depth = 0): unknown => {
    const schema = resolve(schemaRef);
    if (!isObject(schema) || depth > MAX_DEPTH) return null;
    if ('example' in schema) return schema.example;
    if ('default' in schema) return schema.default;
    if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
    for (const key of ['allOf', 'oneOf', 'anyOf'] as const) {
      if (Array.isArray(schema[key]) && schema[key].length) {
        if (key !== 'allOf') return sample(schema[key][0], depth + 1);
        return Object.assign({}, ...schema[key].map(part => { const value = sample(part, depth + 1); return isObject(value) ? value : {}; }));
      }
    }
    const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
    if (type === 'object' || isObject(schema.properties)) {
      const result: Obj = {};
      for (const [key, property] of Object.entries(isObject(schema.properties) ? schema.properties : {})) result[key] = sample(property, depth + 1);
      return result;
    }
    if (type === 'array') return [sample(schema.items, depth + 1)];
    if (type === 'integer' || type === 'number') return 0;
    if (type === 'boolean') return false;
    if (type === 'string') return schema.format === 'date-time' ? '2026-01-01T00:00:00Z' : schema.format === 'date' ? '2026-01-01' : 'string';
    return null;
  };

  const securitySchemes = isObject(spec.components) && isObject(spec.components.securitySchemes) ? spec.components.securitySchemes : {};
  const authFor = (requirements: unknown): Obj | undefined => {
    if (!Array.isArray(requirements)) return undefined;
    if (requirements.length === 0) return { type: 'noauth' };
    const first = requirements.find(isObject);
    const name = first ? Object.keys(first)[0] : undefined;
    const scheme = name ? resolve(securitySchemes[name]) : undefined;
    if (!isObject(scheme)) return undefined;
    if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'bearer') {
      return { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] };
    }
    if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'basic') {
      return { type: 'basic', basic: [{ key: 'username', value: '{{username}}', type: 'string' }, { key: 'password', value: '{{password}}', type: 'string' }] };
    }
    if (scheme.type === 'apiKey' && typeof scheme.name === 'string' && (scheme.in === 'header' || scheme.in === 'query')) {
      return { type: 'apikey', apikey: [
        { key: 'key', value: scheme.name, type: 'string' }, { key: 'value', value: '{{apiKey}}', type: 'string' },
        { key: 'in', value: scheme.in, type: 'string' },
      ] };
    }
    if (scheme.type === 'oauth2' || scheme.type === 'openIdConnect') {
      return { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] };
    }
    return undefined;
  };

  const folders = new Map<string, Obj[]>();
  let operations = 0;
  for (const [path, pathItemRef] of Object.entries(paths)) {
    const pathItem = resolve(pathItemRef);
    if (!isObject(pathItem)) continue;
    const shared = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];
    for (const method of METHODS) {
      const operation = pathItem[method];
      if (!isObject(operation)) continue;
      operations += 1;
      const parameters = new Map<string, Obj>();
      for (const parameterRef of [...shared, ...(Array.isArray(operation.parameters) ? operation.parameters : [])]) {
        const parameter = resolve(parameterRef);
        if (isObject(parameter) && typeof parameter.name === 'string') parameters.set(`${parameter.in}:${parameter.name}`, parameter);
      }
      const list = [...parameters.values()];
      const exampleOf = (parameter: Obj) => {
        const value = 'example' in parameter ? parameter.example : sample(parameter.schema);
        return value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
      };
      const segments = path.split('/').filter(Boolean).map(segment => segment.replace(/^\{(.+)\}$/, ':$1'));
      const query = list.filter(parameter => parameter.in === 'query')
        .map(parameter => ({ key: parameter.name, value: exampleOf(parameter), ...(parameter.required ? {} : { disabled: true }),
          ...(typeof parameter.description === 'string' ? { description: parameter.description } : {}) }));
      const enabledQuery = query.filter(parameter => !parameter.disabled);
      const url: Obj = {
        raw: `{{baseUrl}}/${segments.join('/')}${enabledQuery.length ? `?${enabledQuery.map(parameter => `${parameter.key}=${parameter.value}`).join('&')}` : ''}`,
        host: ['{{baseUrl}}'],
        path: segments,
      };
      if (query.length) url.query = query;
      const variables = list.filter(parameter => parameter.in === 'path').map(parameter => ({ key: parameter.name, value: exampleOf(parameter),
        ...(typeof parameter.description === 'string' ? { description: parameter.description } : {}) }));
      if (variables.length) url.variable = variables;
      const header = list.filter(parameter => parameter.in === 'header')
        .map(parameter => ({ key: parameter.name, value: exampleOf(parameter) }));

      const request: Obj = { method: method.toUpperCase(), header, url };
      const body = resolve(operation.requestBody);
      if (isObject(body) && isObject(body.content)) {
        const [mediaType, media] = Object.entries(body.content)[0] ?? [];
        if (typeof mediaType === 'string' && isObject(media)) {
          header.push({ key: 'Content-Type', value: mediaType });
          const firstExample = isObject(media.examples) ? resolve(Object.values(media.examples)[0]) : undefined;
          const example = 'example' in media ? media.example : isObject(firstExample) && 'value' in firstExample ? firstExample.value : sample(media.schema);
          request.body = mediaType.includes('json')
            ? { mode: 'raw', raw: JSON.stringify(example ?? {}, null, 2), options: { raw: { language: 'json' } } }
            : { mode: 'raw', raw: typeof example === 'string' ? example : '' };
        }
      }
      const auth = authFor(operation.security);
      if (auth) request.auth = auth;
      const description = [operation.summary, operation.description].filter(part => typeof part === 'string' && part).join('\n\n');
      if (description) request.description = description;

      const name = typeof operation.summary === 'string' && operation.summary.trim() ? operation.summary.trim()
        : typeof operation.operationId === 'string' ? operation.operationId : `${method.toUpperCase()} ${path}`;
      const tag = Array.isArray(operation.tags) && typeof operation.tags[0] === 'string' ? operation.tags[0] : 'Other';
      const item: Obj = { id: `openapi ${method.toUpperCase()} ${path}`, name, request };
      if (!folders.has(tag)) folders.set(tag, []);
      folders.get(tag)!.push(item);
    }
  }
  if (!operations) throw new Error('The specification has no operations under "paths".');

  const server = Array.isArray(spec.servers) && isObject(spec.servers[0]) && typeof spec.servers[0].url === 'string' ? spec.servers[0].url : '';
  const collection: Obj = {
    info: {
      name: typeof info.title === 'string' && info.title.trim() ? info.title.trim() : 'OpenAPI import',
      schema: COLLECTION_SCHEMA,
      ...(typeof info.description === 'string' ? { description: info.description } : {}),
      ...(typeof info.version === 'string' ? { version: info.version } : {}),
    },
    item: [...folders].map(([name, item]) => ({ name, item })),
    variable: [{ key: 'baseUrl', value: server.replace(/\/+$/, '') }],
  };
  const auth = authFor(spec.security);
  if (auth && auth.type !== 'noauth') collection.auth = auth;
  // Validate the result as any upload would be.
  return parseCollection(JSON.stringify(collection));
}
