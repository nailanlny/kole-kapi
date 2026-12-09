/**
 * MVP-20: the real-world flow from the backlog's pilot checklist, end to end on the server layer.
 * Developer uploads → partial update → Viewer downloads → the file is imported again
 * with the content of the chosen revision.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDb, addMember, PASSWORD } from './helpers.ts';
import type { Db } from '../src/server/db.ts';
import { signIn, sessionMember } from '../src/server/auth.ts';
import * as ws from '../src/server/workspace.ts';
import { startUpdate, reviewUpdate, publishUpdate } from '../src/server/updates.ts';
import * as envs from '../src/server/environments.ts';
import { parseCollection, requestSummaries } from '../src/domain/collections.ts';
import { parseEnvironment } from '../src/domain/environments.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const request = (name: string, method: string, path: string, extra: object = {}) => ({ name, request: { method, url: `{{baseUrl}}/${path}`, ...extra } });
const collection = (item: unknown[]) => JSON.stringify({ info: { name: 'Payments', schema }, item });

async function signedIn(db: Db, email: string) {
  const session = await signIn(db, email, PASSWORD);
  assert.ok(session.ok, `${email} can sign in`);
  return ws.loadActor(db, (await sessionMember(db, session.token))!);
}

test('pilot checklist: the whole flow works for a real team', () => withDb(async db => {
  await addMember(db, 'Admin', 'Admin');
  await addMember(db, 'Dev', 'Editor');
  await addMember(db, 'Qa', 'Viewer');
  const projectId = await ws.createProject(db, await signedIn(db, 'admin@example.test'), { name: 'Payments', description: 'Payment APIs' });
  // Like the app, load the member's access again for each step (a new request).
  const admin = await signedIn(db, 'admin@example.test');
  const devId = (await db.query<{ id: string }>("select id from members where email = 'dev@example.test'"))[0].id;
  const qaId = (await db.query<{ id: string }>("select id from members where email = 'qa@example.test'"))[0].id;
  await ws.setProjectAccess(db, admin, projectId, devId, true);
  await ws.setProjectAccess(db, admin, projectId, qaId, true);
  const dev = await signedIn(db, 'dev@example.test');
  const qa = await signedIn(db, 'qa@example.test');

  // [x] The first upload of A, B, and C works.
  const { id } = await ws.publishNewCollection(db, dev, { projectId, name: 'Payments API', note: 'First version', text: collection([
    { name: 'Payments', item: [request('A', 'GET', 'payments'), request('B', 'POST', 'payments'), request('C', 'POST', 'refunds')] },
  ]) });

  // [x] Uploading changes to B and C results in A, the new B, and the new C.
  const uploadId = await startUpdate(db, dev, { collectionId: id, note: 'Sprint 2', text: collection([
    { name: 'Payments', item: [request('B', 'POST', 'payments', { description: 'v2' }), request('C', 'POST', 'refunds', { description: 'v2' })] },
  ]) });
  const review = await reviewUpdate(db, dev, uploadId);
  // [x] A is only removed when an Editor chooses to remove it.
  assert.deepEqual(review?.preview.missing.map(entry => entry.name), ['A']);
  await publishUpdate(db, dev, uploadId, 1, { choices: {}, remove: [] });

  // [x] A downloaded collection can be imported again, with the content of the chosen revision.
  const latest = await ws.downloadCollection(db, qa, id);
  const imported = parseCollection(latest!.document);
  assert.deepEqual(requestSummaries(imported).map(entry => entry.name), ['A', 'B', 'C']);
  assert.ok(latest!.document.includes('"v2"'));
  // [x] Old revisions can still be downloaded.
  const first = parseCollection((await ws.downloadCollection(db, qa, id, 1))!.document);
  assert.ok(!JSON.stringify(first).includes('"v2"'));

  // [x] The latest environment and its history are available; secret values are never stored.
  const { id: envId } = await envs.publishNewEnvironment(db, dev, { projectId, note: '', text: JSON.stringify({
    name: 'Staging', values: [{ key: 'baseUrl', value: 'https://staging.example.test' }, { key: 'token', value: 'real', type: 'secret' }] }) });
  const environment = parseEnvironment((await envs.downloadEnvironment(db, qa, envId))!.document);
  assert.deepEqual(environment.values.map(variable => [variable.key, variable.value]), [['baseUrl', 'https://staging.example.test'], ['token', '']]);

  // [x] A Viewer can download but cannot change anything.
  await assert.rejects(startUpdate(db, qa, { collectionId: id, note: '', text: collection([]) }), /Access denied/);
  await assert.rejects(envs.publishNewEnvironment(db, qa, { projectId, note: '', name: 'Prod', text: JSON.stringify({ name: 'Prod', values: [] }) }), /Access denied/);

  // [x] Data stays available after the uploader's account is deactivated.
  await ws.setMemberActive(db, admin, devId, false);
  const after = await ws.getCollection(db, qa, id);
  assert.equal(after?.latest.revision, 2);
  assert.equal(after?.latest.publisher_name, 'Dev');

  // [x] The activity log shows uploads, publishes, downloads, and access changes.
  const actions = new Set((await ws.recentActivity(db, admin)).map(row => row.action));
  for (const action of ['collection_published', 'collection_downloaded', 'environment_published', 'environment_downloaded',
    'access_granted', 'member_deactivated', 'sign_in']) {
    assert.ok(actions.has(action), action);
  }
}));
