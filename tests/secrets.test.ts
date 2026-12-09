import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearSecrets } from '../src/domain/secrets.ts';
import { parseCollection } from '../src/domain/collections.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const collection = {
  info: { name: 'Payments', schema },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: 'eyJhbGciOiJIUzI1NiJ9.real', type: 'string' }] },
  variable: [
    { key: 'baseUrl', value: 'https://api.example.test' },
    { key: 'apiKey', value: 'live_123456' },
    { key: 'accessToken', value: '{{token}}' },
  ],
  item: [{
    name: 'Payments',
    auth: { type: 'apikey', apikey: [{ key: 'key', value: 'X-API-Key' }, { key: 'value', value: 'sk_live_abc' }, { key: 'in', value: 'header' }] },
    item: [{
      name: 'Create',
      request: {
        method: 'POST',
        header: [
          { key: 'Authorization', value: 'Bearer abc.def.ghi' },
          { key: 'Content-Type', value: 'application/json' },
          { key: 'X-Trace', value: 'keep-me' },
        ],
        url: {
          raw: 'https://admin:hunter2@api.example.test/payments?api_key=abc123&page=2',
          protocol: 'https', host: ['api', 'example', 'test'], path: ['payments'],
          query: [{ key: 'api_key', value: 'abc123' }, { key: 'page', value: '2' }],
        },
        body: { mode: 'raw', raw: '{"amount":100}' },
      },
      response: [{
        name: 'Created', code: 201,
        originalRequest: { method: 'POST', header: [{ key: 'Authorization', value: 'Basic dXNlcjpwYXNz' }], url: 'https://api.example.test/payments' },
        body: '{"id":1}',
      }],
    }, {
      name: 'Basic login',
      request: { method: 'GET', url: 'https://api.example.test/me', auth: { type: 'basic', basic: [{ key: 'username', value: 'ana' }, { key: 'password', value: 'p@ss' }] } },
    }],
  }],
};

test('secret values are removed everywhere they are commonly kept', () => {
  const { document, cleared } = clearSecrets(collection);
  const text = JSON.stringify(document);
  for (const secret of ['eyJhbGciOiJIUzI1NiJ9.real', 'live_123456', 'sk_live_abc', 'abc.def.ghi', 'hunter2', 'abc123', 'dXNlcjpwYXNz', 'p@ss']) {
    assert.ok(!text.includes(secret), `still contains ${secret}`);
  }
  // The api_key in the raw URL and in the query list is reported once.
  assert.equal(cleared.length, 8);
  assert.ok(cleared.includes('Payments / Create: header Authorization'));
  assert.ok(cleared.includes('Payments / Create / Created: header Authorization'));
  assert.ok(cleared.includes('collection: variable apiKey'));
  for (const place of cleared) for (const secret of ['hunter2', 'abc123', 'sk_live_abc']) assert.ok(!place.includes(secret));
});

test('names, settings, variable references and normal values are kept', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- walking a JSON fixture
  const document = clearSecrets(collection).document as any;
  const create = document.item[0].item[0];
  assert.equal(document.variable[0].value, 'https://api.example.test');
  assert.equal(document.variable[2].value, '{{token}}');
  assert.deepEqual(document.item[0].auth.apikey.map((entry: { value: string }) => entry.value), ['X-API-Key', '', 'header']);
  assert.deepEqual(create.request.header.map((entry: { value: string }) => entry.value), ['', 'application/json', 'keep-me']);
  assert.equal(create.request.url.raw, 'https://admin:@api.example.test/payments?api_key=&page=2');
  assert.deepEqual(create.request.url.query.map((entry: { value: string }) => entry.value), ['', '2']);
  assert.equal(create.request.body.raw, '{"amount":100}');
});

test('the original object is not changed and the result is still a valid collection', () => {
  const before = JSON.stringify(collection);
  const { document } = clearSecrets(collection);
  assert.equal(JSON.stringify(collection), before);
  assert.doesNotThrow(() => parseCollection(JSON.stringify(document)));
});

test('a collection that only uses variables needs no changes', () => {
  const clean = {
    info: { name: 'Clean', schema },
    auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
    item: [{ name: 'Me', request: { method: 'GET', header: [{ key: 'Authorization', value: 'Bearer {{token}}' }], url: '{{baseUrl}}/me?api_key={{apiKey}}' } }],
  };
  assert.deepEqual(clearSecrets(clean), { document: clean, cleared: [] });
});
