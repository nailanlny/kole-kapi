import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDb, addMember } from './helpers.ts';
import type { Db } from '../src/server/db.ts';
import * as ws from '../src/server/workspace.ts';
import * as envs from '../src/server/environments.ts';
import { StaleUpdateError } from '../src/server/updates.ts';

const env = (values: object[], name = 'Staging') => JSON.stringify({ name, values });
const v1 = env([{ key: 'baseUrl', value: 'https://staging.example.test' }, { key: 'token', value: 'real-token', type: 'secret' }]);
const v2 = env([{ key: 'baseUrl', value: 'https://staging2.example.test' }, { key: 'timeout', value: '30' }]);

async function actor(db: Db, id: string) {
  const [member] = await db.query<{ id: string; display_name: string; email: string; role: 'Admin' | 'Editor' | 'Viewer'; active: boolean }>(
    'select id, display_name, email, role, active from members where id = $1', [id]);
  return ws.loadActor(db, member);
}

async function setup(db: Db) {
  const admin = await addMember(db, 'Admin', 'Admin');
  const editor = await addMember(db, 'Editor', 'Editor');
  const viewer = await addMember(db, 'Viewer', 'Viewer');
  const projectId = await ws.createProject(db, await actor(db, admin), { name: 'Payments', description: '' });
  for (const id of [editor, viewer]) await ws.setProjectAccess(db, await actor(db, admin), projectId, id, true);
  return { admin, editor, viewer, projectId };
}

test('an Editor uploads an environment; secret values are never stored', () => withDb(async db => {
  const { editor, viewer, projectId } = await setup(db);
  const { id, cleared } = await envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: 'First', text: v1 });
  assert.deepEqual(cleared, ['token']);
  const stored = await db.query<{ document: string }>('select document from environment_revisions');
  assert.ok(!stored[0].document.includes('real-token'));
  const list = await envs.listEnvironments(db, await actor(db, viewer), projectId);
  assert.deepEqual(list.map(row => [row.name, row.latest_revision, row.variables]), [['Staging', 1, 2]]);
  const detail = await envs.getEnvironment(db, await actor(db, viewer), id);
  assert.deepEqual(detail?.latest.cleared_secrets, ['token']);
  await assert.rejects(envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: '', text: v1 }), /already has an environment/);
  await assert.rejects(envs.publishNewEnvironment(db, await actor(db, viewer), { projectId, note: '', name: 'Other', text: v1 }), /Access denied/);
  await assert.rejects(envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: '', text: '{"info":{},"item":[]}' }), /collection/);
}));

test('a full new version is previewed, then published; earlier versions stay downloadable', () => withDb(async db => {
  const { editor, viewer, projectId } = await setup(db);
  const { id } = await envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: '', text: v1 });
  const uploadId = await envs.startEnvironmentUpdate(db, await actor(db, editor), { environmentId: id, text: v2, note: 'New host' });
  const review = await envs.reviewEnvironmentUpdate(db, await actor(db, editor), uploadId);
  assert.deepEqual(review?.diff, { added: ['timeout'], changed: ['baseUrl'], removed: ['token'], unchanged: 0, renamed: null });
  assert.equal((await envs.getEnvironment(db, await actor(db, viewer), id))?.latest.revision, 1);

  await envs.publishEnvironmentUpdate(db, await actor(db, editor), uploadId, 1);
  const latest = await envs.downloadEnvironment(db, await actor(db, viewer), id);
  assert.equal(latest?.revision, 2);
  assert.ok(latest?.document.includes('staging2'));
  const first = await envs.downloadEnvironment(db, await actor(db, viewer), id, 1);
  assert.ok(first?.document.includes('https://staging.example.test') && !first.document.includes('real-token'));
  assert.equal(await envs.downloadEnvironment(db, await actor(db, viewer), id, 3), null);
}));

test('stale previews are refused, and only the uploader sees a pending version', () => withDb(async db => {
  const { admin, editor, projectId } = await setup(db);
  const { id } = await envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: '', text: v1 });
  const mine = await envs.startEnvironmentUpdate(db, await actor(db, editor), { environmentId: id, text: v2, note: '' });
  const theirs = await envs.startEnvironmentUpdate(db, await actor(db, admin), { environmentId: id, text: v2, note: '' });
  assert.equal(await envs.reviewEnvironmentUpdate(db, await actor(db, admin), mine), null);
  await envs.publishEnvironmentUpdate(db, await actor(db, admin), theirs, 1);
  await assert.rejects(envs.publishEnvironmentUpdate(db, await actor(db, editor), mine, 1),
    (error: unknown) => error instanceof StaleUpdateError && error.latest === 2);
  assert.equal(await envs.discardEnvironmentUpdate(db, await actor(db, editor), mine), id);
}));

test('Viewers cannot upload, access is checked on every download, and downloads are logged', () => withDb(async db => {
  const { admin, editor, viewer, projectId } = await setup(db);
  const { id } = await envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: '', text: v1 });
  await assert.rejects(envs.startEnvironmentUpdate(db, await actor(db, viewer), { environmentId: id, text: v2, note: '' }), /Access denied/);
  assert.ok(await envs.downloadEnvironment(db, await actor(db, viewer), id));
  await ws.setProjectAccess(db, await actor(db, admin), projectId, viewer, false);
  assert.equal(await envs.downloadEnvironment(db, await actor(db, viewer), id), null);
  assert.equal(await envs.getEnvironment(db, await actor(db, viewer), id), null);
  const activity = (await ws.recentActivity(db, await actor(db, admin))).map(row => `${row.action}:${row.target_name}`);
  assert.ok(activity.includes('environment_published:Staging'));
  assert.ok(activity.includes('environment_downloaded:Staging'));
}));
