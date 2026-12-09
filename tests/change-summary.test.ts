import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeChange, describeChange } from '../src/domain/change-summary.ts';
import { parseCollection } from '../src/domain/collections.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const request = (name: string, method: string, path: string, extra: object = {}) =>
  ({ name, request: { method, url: `{{baseUrl}}/${path}`, ...extra } });
const doc = (item: unknown[], extra: object = {}) =>
  parseCollection(JSON.stringify({ info: { name: 'Payments', schema }, item, ...extra }));

const v1 = doc([{ name: 'Payments', item: [
  request('List', 'GET', 'payments'),
  request('Create', 'POST', 'payments'),
  request('Refund', 'POST', 'payments/{{id}}/refund'),
] }]);

test('lists added, changed and removed requests between two revisions', () => {
  const v2 = doc([{ name: 'Payments', item: [
    request('List', 'GET', 'payments'),
    request('Create', 'POST', 'payments', { body: { mode: 'raw', raw: '{"amount":1}' } }),
    request('Cancel', 'POST', 'payments/{{id}}/cancel'),
  ] }]);
  const summary = summarizeChange(v1, v2);
  assert.deepEqual(summary, {
    added: ['POST Payments / Cancel'],
    changed: ['POST Payments / Create: body'],
    removed: ['POST Payments / Refund'],
    shared: [],
  });
  assert.equal(describeChange(summary), '1 request added, 1 changed, 1 removed');
});

test('a renamed request is shown as a change, never hidden', () => {
  const v2 = doc([{ name: 'Payments', item: [
    request('List', 'GET', 'payments'),
    request('Create payment', 'POST', 'payments'),
    request('Refund', 'POST', 'payments/{{id}}/refund'),
  ] }]);
  const summary = summarizeChange(v1, v2);
  assert.deepEqual(summary.changed, ['POST Payments / Create payment: renamed, moved or duplicated']);
  assert.deepEqual(summary.removed, []);
});

test('describes no change and shared setting changes in plain words', () => {
  assert.equal(describeChange(summarizeChange(v1, v1)), 'No request changes');
  const withAuth = doc(v1.item, { auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] } });
  const summary = summarizeChange(v1, withAuth);
  assert.deepEqual(summary.shared, ['Collection: auth']);
  assert.equal(describeChange(summary), 'No request changes; shared settings changed');
  assert.equal(describeChange({ added: ['a', 'b'], changed: [], removed: [], shared: [] }), '2 requests added');
  assert.equal(describeChange({ added: [], changed: ['a', 'b'], removed: ['c'], shared: [] }), '2 requests changed, 1 removed');
});
