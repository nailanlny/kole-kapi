import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewUpdate, applyUpdate, MergeError } from '../src/domain/merge.ts';
import { parseCollection, requestSummaries, type CollectionDocument } from '../src/domain/collections.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const request = (name: string, method: string, path: string, extra: object = {}) =>
  ({ name, request: { method, url: `{{baseUrl}}/${path}`, ...extra } });
const doc = (item: unknown[], extra: object = {}) =>
  parseCollection(JSON.stringify({ info: { name: 'Payments', schema }, item, ...extra }));
const names = (collection: CollectionDocument) => requestSummaries(collection).map(entry => `${entry.folder}|${entry.name}|${entry.method}`);

// Revision 1: A, B, C in a folder.
const v1 = doc([{ name: 'Payments', item: [
  request('A — List', 'GET', 'payments'),
  request('B — Create', 'POST', 'payments'),
  request('C — Refund', 'POST', 'payments/{{id}}/refund'),
] }]);

test('uploading only B and C keeps A and updates B and C (the main scenario)', () => {
  const upload = doc([{ name: 'Payments', item: [
    request('B — Create', 'POST', 'payments', { body: { mode: 'raw', raw: '{"amount":1}' } }),
    request('C — Refund', 'POST', 'payments/{{id}}/refund', { header: [{ key: 'X-Reason', value: 'duplicate' }] }),
  ] }]);
  const preview = previewUpdate(v1, upload);
  assert.deepEqual(preview.changed.map(entry => [entry.incoming.name, entry.parts]), [['B — Create', ['body']], ['C — Refund', ['headers']]]);
  assert.deepEqual(preview.missing.map(entry => entry.name), ['A — List']);
  assert.equal(preview.uncertain.length, 0);

  const { document, summary } = applyUpdate(v1, upload, { choices: {}, remove: [] });
  assert.deepEqual(names(document), ['Payments|A — List|GET', 'Payments|B — Create|POST', 'Payments|C — Refund|POST']);
  assert.deepEqual(summary, { added: 0, updated: 2, removed: 0, unchanged: 0 });
  const items = (document.item[0].item as { request: { body?: unknown; header?: unknown } }[]);
  assert.deepEqual(items[1].request.body, { mode: 'raw', raw: '{"amount":1}' });
  assert.deepEqual(items[2].request.header, [{ key: 'X-Reason', value: 'duplicate' }]);
  assert.doesNotThrow(() => parseCollection(JSON.stringify(document)));
});

test('A is only removed when the Editor chooses to remove it', () => {
  const upload = doc([{ name: 'Payments', item: [request('B — Create', 'POST', 'payments')] }]);
  const keyOfA = previewUpdate(v1, upload).missing.find(entry => entry.name === 'A — List')!.key;
  const { document, summary } = applyUpdate(v1, upload, { choices: {}, remove: [keyOfA] });
  assert.deepEqual(names(document), ['Payments|B — Create|POST', 'Payments|C — Refund|POST']);
  assert.equal(summary.removed, 1);
});

test('a request that the upload updates cannot also be removed', () => {
  const upload = doc([{ name: 'Payments', item: [request('B — Create', 'POST', 'payments', { description: 'new' })] }]);
  const keyOfB = previewUpdate(v1, upload).changed[0].existing.key;
  assert.throws(() => applyUpdate(v1, upload, { choices: {}, remove: [keyOfB] }), MergeError);
});

test('new requests are added in their folder, and new folders are created', () => {
  const upload = doc([
    { name: 'Payments', item: [request('D — Cancel', 'POST', 'payments/{{id}}/cancel')] },
    { name: 'Customers', description: 'Customer APIs', item: [request('List customers', 'GET', 'customers')] },
  ]);
  const preview = previewUpdate(v1, upload);
  assert.deepEqual(preview.added.map(entry => entry.name), ['D — Cancel', 'List customers']);
  const { document } = applyUpdate(v1, upload, { choices: {}, remove: [] });
  assert.deepEqual(names(document), ['Payments|A — List|GET', 'Payments|B — Create|POST', 'Payments|C — Refund|POST',
    'Payments|D — Cancel|POST', 'Customers|List customers|GET']);
  assert.equal((document.item[1] as { description?: string }).description, 'Customer APIs');
});

test('a renamed or moved request is never overwritten silently: the Editor must choose', () => {
  // Same method and URL as B, but a new name: maybe a rename, maybe a second example.
  const upload = doc([{ name: 'Payments', item: [request('B — Create payment (v2)', 'POST', 'payments')] }]);
  const preview = previewUpdate(v1, upload);
  assert.equal(preview.uncertain.length, 1);
  assert.deepEqual(preview.uncertain[0].candidates.map(entry => entry.name), ['B — Create']);
  assert.ok(!preview.missing.some(entry => entry.name === 'B — Create'));
  assert.throws(() => applyUpdate(v1, upload, { choices: {}, remove: [] }), /Choose what to do/);

  const incomingKey = preview.uncertain[0].incoming.key;
  const updated = applyUpdate(v1, upload, { choices: { [incomingKey]: preview.uncertain[0].candidates[0].key }, remove: [] });
  assert.deepEqual(names(updated.document), ['Payments|A — List|GET', 'Payments|B — Create payment (v2)|POST', 'Payments|C — Refund|POST']);
  const asNew = applyUpdate(v1, upload, { choices: { [incomingKey]: 'new' }, remove: [] });
  assert.equal(requestSummaries(asNew.document).length, 4);
  assert.throws(() => applyUpdate(v1, upload, { choices: { [incomingKey]: '9.9' }, remove: [] }), /not one of the suggested/);
});

test('duplicate names in one folder are uncertain, not guessed', () => {
  const twoExamples = doc([{ name: 'Payments', item: [request('Create', 'POST', 'payments'), request('Create', 'POST', 'payments', { description: 'card' })] }]);
  const upload = doc([{ name: 'Payments', item: [request('Create', 'POST', 'payments', { description: 'changed' })] }]);
  const preview = previewUpdate(twoExamples, upload);
  assert.equal(preview.uncertain.length, 1);
  assert.equal(preview.uncertain[0].candidates.length, 2);
});

test('two uploaded requests cannot update the same existing request', () => {
  const upload = doc([{ name: 'Payments', item: [request('B — Create', 'POST', 'payments'), request('B2', 'POST', 'payments')] }]);
  const preview = previewUpdate(v1, upload);
  const choices = Object.fromEntries(preview.uncertain.map(entry => [entry.incoming.key, entry.candidates[0].key]));
  const certainB = preview.unchanged.find(entry => entry.incoming.name === 'B — Create');
  assert.ok(certainB);
  choices[preview.uncertain[0].incoming.key] = certainB.existing.key;
  assert.throws(() => applyUpdate(v1, upload, { choices, remove: [] }), /more than one/);
});

test('matching by Postman id survives a rename', () => {
  const withIds = doc([{ name: 'Payments', item: [{ id: 'req-a', ...request('A', 'GET', 'a') }, { id: 'req-b', ...request('B', 'GET', 'b') }] }]);
  const upload = doc([{ name: 'Payments', item: [{ id: 'req-b', ...request('B renamed', 'GET', 'b') }] }]);
  const preview = previewUpdate(withIds, upload);
  assert.deepEqual(preview.changed.map(entry => entry.existing.name), ['B']);
  assert.deepEqual(names(applyUpdate(withIds, upload, { choices: {}, remove: [] }).document), ['Payments|A|GET', 'Payments|B renamed|GET']);
});

test('identical uploads change nothing, ignoring generated ids', () => {
  const again = doc([{ name: 'Payments', item: [
    { id: 'new-id', ...request('A — List', 'GET', 'payments') },
    request('B — Create', 'POST', 'payments'),
    request('C — Refund', 'POST', 'payments/{{id}}/refund'),
  ] }]);
  const preview = previewUpdate(v1, again);
  assert.equal(preview.unchanged.length, 3);
  assert.equal(preview.changed.length + preview.added.length + preview.missing.length + preview.shared.length, 0);
});

test('shared settings changes are listed and applied; variables merge by key', () => {
  const base = doc([{ name: 'Payments', item: [request('A', 'GET', 'a')] }], {
    variable: [{ key: 'baseUrl', value: 'https://old.example.test' }, { key: 'version', value: '1' }],
  });
  const upload = doc([{ name: 'Payments', auth: { type: 'noauth' }, item: [request('A', 'GET', 'a')] }], {
    variable: [{ key: 'baseUrl', value: 'https://new.example.test' }, { key: 'timeout', value: '30' }],
    event: [{ listen: 'prerequest', script: { exec: ['// new'] } }],
  });
  const preview = previewUpdate(base, upload);
  assert.deepEqual(preview.shared, ['Collection: scripts', 'Collection: variable baseUrl changed', 'Collection: variable timeout added', 'Folder Payments: auth']);
  const { document } = applyUpdate(base, upload, { choices: {}, remove: [] });
  assert.deepEqual(document.variable, [{ key: 'baseUrl', value: 'https://new.example.test' }, { key: 'version', value: '1' }, { key: 'timeout', value: '30' }]);
});

test('the inputs are never changed', () => {
  const upload = doc([{ name: 'Payments', item: [request('B — Create', 'POST', 'payments', { description: 'x' })] }]);
  const [before, uploadBefore] = [JSON.stringify(v1), JSON.stringify(upload)];
  applyUpdate(v1, upload, { choices: {}, remove: [previewUpdate(v1, upload).missing[0].key] });
  assert.equal(JSON.stringify(v1), before);
  assert.equal(JSON.stringify(upload), uploadBefore);
});
