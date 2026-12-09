import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCollection, requestSummaries, MAX_COLLECTION_BYTES } from '../src/domain/collections.ts';

const document = {
  info: { name: 'Payments', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] },
  variable: [{ key: 'baseUrl', value: 'https://example.test' }],
  item: [{ name: 'Payments', event: [{ listen: 'prerequest', script: { exec: ['// preserved'] } }], item: [
    { name: 'Create', request: { method: 'POST', url: { raw: '{{baseUrl}}/payments', host: ['{{baseUrl}}'], path: ['payments'] }, body: { mode: 'raw', raw: '{"amount":100}' }, header: [{ key: 'Content-Type', value: 'application/json' }] }, response: [] },
    { name: 'List', request: '{{baseUrl}}/payments' },
  ] }],
};

test('Postman round trip preserves folders and all request and shared settings', () => {
  const parsed = parseCollection(JSON.stringify(document));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), document);
  assert.deepEqual(requestSummaries(parsed), [
    { name: 'Create', folder: 'Payments', method: 'POST', url: '{{baseUrl}}/payments' },
    { name: 'List', folder: 'Payments', method: 'GET', url: '{{baseUrl}}/payments' },
  ]);
});

test('rejects malformed JSON, environment files, unsupported schema and invalid request fields', () => {
  assert.throws(() => parseCollection('{'), /JSON/);
  assert.throws(() => parseCollection('{"values":[]}'), /Postman/);
  assert.throws(() => parseCollection(JSON.stringify({ ...document, info: { ...document.info, schema: 'https://example.test/schema' } })), /v2.1/);
  assert.throws(() => parseCollection(JSON.stringify({ ...document, item: [{ name: 'Bad', request: { method: 123 } }] })), /Postman/);
});

test('limits bytes and nesting before recursive schema validation', () => {
  assert.throws(() => parseCollection(' '.repeat(MAX_COLLECTION_BYTES + 1)), /2 MB/);
  let item: object = { name: 'Request', request: 'https://example.test' };
  for (let i = 0; i < 40; i++) item = { name: 'Folder', item: [item] };
  assert.throws(() => parseCollection(JSON.stringify({ ...document, item: [item] })), /nested too deeply/);
});

test('accepts UTF-8 BOM and empty collections', () => {
  assert.deepEqual(parseCollection('\uFEFF' + JSON.stringify(document)), document);
  assert.equal(requestSummaries(parseCollection(JSON.stringify({ ...document, item: [] }))).length, 0);
});

test('structured URLs without raw retain active query parameters and fragment', () => {
  const parsed = parseCollection(JSON.stringify({ ...document, item: [{ name: 'Search', request: {
    method: 'GET', url: { protocol: 'https', host: ['example', 'test'], path: ['search'],
      query: [{ key: 'q', value: '{{term}}' }, { key: 'skip', value: '1', disabled: true }, { key: 'flag', value: null }], hash: 'results' },
  } }] }));
  assert.equal(requestSummaries(parsed)[0].url, 'https://example.test/search?q={{term}}&flag#results');
});
