import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDb, addMember } from './helpers.ts';
import type { Db } from '../src/server/db.ts';
import * as ws from '../src/server/workspace.ts';
import { startUpdate, reviewUpdate, publishUpdate, discardUpdate, StaleUpdateError } from '../src/server/updates.ts';
import { requestSummaries, parseCollection } from '../src/domain/collections.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const request = (name: string, method: string, path: string, extra: object = {}) => ({ name, request: { method, url: `{{baseUrl}}/${path}`, ...extra } });
const text = (item: unknown[]) => JSON.stringify({ info: { name: 'Payments', schema }, item });
const v1 = text([{ name: 'Payments', item: [request('A', 'GET', 'payments'), request('B', 'POST', 'payments'), request('C', 'POST', 'refunds')] }]);
const bAndC = text([{ name: 'Payments', item: [
  request('B', 'POST', 'payments', { description: 'new B' }),
  request('C', 'POST', 'refunds', { header: [{ key: 'Authorization', value: 'Bearer real-token-123' }] }),
] }]);

async function actor(db: Db, id: string) {
  const [member] = await db.query<{ id: string; display_name: string; email: string; role: 'Admin' | 'Editor' | 'Viewer'; active: boolean }>(
    'select id, display_name, email, role, active from members where id = $1', [id]);
  return ws.loadActor(db, member);
}

async function setup(db: Db) {
  const admin = await addMember(db, 'Admin', 'Admin');
  const editor = await addMember(db, 'Editor', 'Editor');
  const other = await addMember(db, 'Other', 'Editor');
  const viewer = await addMember(db, 'Viewer', 'Viewer');
  const projectId = await ws.createProject(db, await actor(db, admin), { name: 'Payments', description: '' });
  for (const id of [editor, other, viewer]) await ws.setProjectAccess(db, await actor(db, admin), projectId, id, true);
  const { id: collectionId } = await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'Payments API', note: '', text: v1 });
  return { admin, editor, other, viewer, projectId, collectionId };
}

const latestNames = async (db: Db, actorId: string, collectionId: string) => {
  const detail = await ws.getCollection(db, await actor(db, actorId), collectionId);
  return { revision: detail!.latest.revision, names: requestSummaries(parseCollection(detail!.latest.document)).map(entry => entry.name) };
};

test('an update waits for review and then publishes A, new B and new C as revision 2', () => withDb(async db => {
  const { editor, viewer, collectionId } = await setup(db);
  const uploadId = await startUpdate(db, await actor(db, editor), { collectionId, text: bAndC, note: 'Sprint 12 changes' });
  assert.deepEqual(await latestNames(db, viewer, collectionId), { revision: 1, names: ['A', 'B', 'C'] });

  const review = await reviewUpdate(db, await actor(db, editor), uploadId);
  assert.equal(review?.baseRevision, 1);
  assert.deepEqual(review?.preview.changed.map(entry => entry.incoming.name), ['B', 'C']);
  assert.deepEqual(review?.preview.missing.map(entry => entry.name), ['A']);
  assert.deepEqual(review?.cleared, ['Payments / C: header Authorization']);

  const result = await publishUpdate(db, await actor(db, editor), uploadId, 1, { choices: {}, remove: [] });
  assert.deepEqual(result.summary, { added: 0, updated: 2, removed: 0, unchanged: 0 });
  assert.deepEqual(await latestNames(db, viewer, collectionId), { revision: 2, names: ['A', 'B', 'C'] });
  const download = await ws.downloadCollection(db, await actor(db, viewer), collectionId);
  assert.ok(download && !download.document.includes('real-token-123') && download.document.includes('new B'));
  const old = await ws.downloadCollection(db, await actor(db, viewer), collectionId, 1);
  assert.ok(old && !old.document.includes('new B'));
  const detail = await ws.getCollection(db, await actor(db, viewer), collectionId);
  assert.equal(detail?.latest.change_note, 'Sprint 12 changes');
  // Revision history explains each change in plain words; revision 1 has nothing to compare with.
  assert.deepEqual(detail?.history.map(row => row.summary), [
    { added: [], changed: ['POST Payments / B: description', 'POST Payments / C: headers'], removed: [], shared: [] },
    null,
  ]);
  assert.equal((await db.query('select * from pending_uploads')).length, 0);
}));

test('if someone publishes first, the stale preview is refused and nothing changes', () => withDb(async db => {
  const { editor, other, viewer, collectionId } = await setup(db);
  const mine = await startUpdate(db, await actor(db, editor), { collectionId, text: bAndC, note: '' });
  const theirs = await startUpdate(db, await actor(db, other), { collectionId, text: text([{ name: 'Payments', item: [request('D', 'GET', 'd')] }]), note: '' });
  await publishUpdate(db, await actor(db, other), theirs, 1, { choices: {}, remove: [] });

  await assert.rejects(publishUpdate(db, await actor(db, editor), mine, 1, { choices: {}, remove: [] }),
    (error: unknown) => error instanceof StaleUpdateError && error.latest === 2);
  assert.deepEqual(await latestNames(db, viewer, collectionId), { revision: 2, names: ['A', 'B', 'C', 'D'] });

  // Reviewing again builds on revision 2, and publishing keeps D.
  const review = await reviewUpdate(db, await actor(db, editor), mine);
  assert.equal(review?.baseRevision, 2);
  await publishUpdate(db, await actor(db, editor), mine, 2, { choices: {}, remove: [] });
  assert.deepEqual(await latestNames(db, viewer, collectionId), { revision: 3, names: ['A', 'B', 'C', 'D'] });
}));

test('a failed publish leaves the latest revision and the upload as they were', () => withDb(async db => {
  const { editor, viewer, collectionId } = await setup(db);
  const renamed = text([{ name: 'Payments', item: [request('B (v2)', 'POST', 'payments')] }]);
  const uploadId = await startUpdate(db, await actor(db, editor), { collectionId, text: renamed, note: '' });
  await assert.rejects(publishUpdate(db, await actor(db, editor), uploadId, 1, { choices: {}, remove: [] }), /Choose what to do/);
  assert.deepEqual(await latestNames(db, viewer, collectionId), { revision: 1, names: ['A', 'B', 'C'] });
  assert.ok(await reviewUpdate(db, await actor(db, editor), uploadId));
}));

test('removing a request only happens when chosen, and shows in the next revision', () => withDb(async db => {
  const { editor, viewer, collectionId } = await setup(db);
  const uploadId = await startUpdate(db, await actor(db, editor), { collectionId, text: bAndC, note: 'Remove A' });
  const review = await reviewUpdate(db, await actor(db, editor), uploadId);
  await publishUpdate(db, await actor(db, editor), uploadId, 1, { choices: {}, remove: [review!.preview.missing[0].key] });
  assert.deepEqual(await latestNames(db, viewer, collectionId), { revision: 2, names: ['B', 'C'] });
  assert.ok(await ws.downloadCollection(db, await actor(db, viewer), collectionId, 1));
}));

test('Viewers cannot upload, and only the uploader sees their pending update', () => withDb(async db => {
  const { editor, other, viewer, collectionId } = await setup(db);
  await assert.rejects(startUpdate(db, await actor(db, viewer), { collectionId, text: bAndC, note: '' }), /Access denied/);
  const uploadId = await startUpdate(db, await actor(db, editor), { collectionId, text: bAndC, note: '' });
  assert.equal(await reviewUpdate(db, await actor(db, other), uploadId), null);
  await assert.rejects(publishUpdate(db, await actor(db, other), uploadId, 1, { choices: {}, remove: [] }), /no longer available/);
  assert.equal(await discardUpdate(db, await actor(db, other), uploadId), null);
  assert.equal(await discardUpdate(db, await actor(db, editor), uploadId), collectionId);
  assert.equal(await reviewUpdate(db, await actor(db, editor), uploadId), null);
}));

test('losing project access or letting the upload expire closes the pending update', () => withDb(async db => {
  const { admin, editor, projectId, collectionId } = await setup(db);
  const uploadId = await startUpdate(db, await actor(db, editor), { collectionId, text: bAndC, note: '' });
  await db.query("update pending_uploads set created_at = now() - interval '2 days', expires_at = now() - interval '1 second'");
  assert.equal(await reviewUpdate(db, await actor(db, editor), uploadId), null);
  const fresh = await startUpdate(db, await actor(db, editor), { collectionId, text: bAndC, note: '' });
  assert.equal((await db.query('select * from pending_uploads')).length, 1);
  await ws.setProjectAccess(db, await actor(db, admin), projectId, editor, false);
  assert.equal(await reviewUpdate(db, await actor(db, editor), fresh), null);
}));

test('invalid files are rejected at upload with a clear reason', () => withDb(async db => {
  const { editor, collectionId } = await setup(db);
  await assert.rejects(startUpdate(db, await actor(db, editor), { collectionId, text: '{"values":[]}', note: '' }), /Postman/);
  await assert.rejects(startUpdate(db, await actor(db, editor), { collectionId, text: 'nope', note: '' }), /not valid JSON/);
}));

test('an OpenAPI file can be published and later updated like a Postman collection', () => withDb(async db => {
  const { editor, viewer, projectId } = await setup(db);
  const spec = (extra: string) => `openapi: 3.0.3
info: { title: Orders, version: 1.0.0 }
paths:
  /orders:
    get: { tags: [Orders], summary: List orders }${extra}`;
  const { id } = await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'Orders API', note: '', text: spec('') });
  const uploadId = await startUpdate(db, await actor(db, editor), {
    collectionId: id, note: 'Sprint 13', text: spec('\n    post: { tags: [Orders], summary: Create order }'),
  });
  await publishUpdate(db, await actor(db, editor), uploadId, 1, { choices: {}, remove: [] });
  const detail = await ws.getCollection(db, await actor(db, viewer), id);
  assert.deepEqual(requestSummaries(parseCollection(detail!.latest.document)).map(entry => `${entry.method} ${entry.name}`),
    ['GET List orders', 'POST Create order']);
  assert.deepEqual(detail?.history[0].summary?.added, ['POST Orders / Create order']);
}));
