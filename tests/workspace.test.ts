import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withDb, addMember } from './helpers.ts';
import type { Db } from '../src/server/db.ts';
import { signIn, sessionMember } from '../src/server/auth.ts';
import * as ws from '../src/server/workspace.ts';
import { PASSWORD } from './helpers.ts';

const fixture = () => readFile(new URL('./fixtures/payments.postman_collection.json', import.meta.url), 'utf8');

async function actor(db: Db, id: string) {
  const [member] = await db.query<{ id: string; display_name: string; email: string; role: 'Admin' | 'Editor' | 'Viewer'; active: boolean }>(
    'select id, display_name, email, role, active from members where id = $1', [id]);
  return ws.loadActor(db, member);
}

async function team(db: Db) {
  const ids = { admin: await addMember(db, 'Admin', 'Admin'), editor: await addMember(db, 'Editor', 'Editor'), viewer: await addMember(db, 'Viewer', 'Viewer') };
  const projectId = await ws.createProject(db, await actor(db, ids.admin), { name: 'Payments', description: 'Payment APIs' });
  for (const id of [ids.editor, ids.viewer]) await ws.setProjectAccess(db, await actor(db, ids.admin), projectId, id, true);
  return { ...ids, projectId };
}

test('only Admins create projects, and the creator gets access', () => withDb(async db => {
  const { admin, editor, projectId } = await team(db);
  await assert.rejects(ws.createProject(db, await actor(db, editor), { name: 'Nope', description: '' }), /Access denied/);
  assert.deepEqual((await ws.listProjects(db, await actor(db, admin))).map(project => project.id), [projectId]);
}));

test('members only see projects they were given', () => withDb(async db => {
  const { admin, viewer, projectId } = await team(db);
  const other = await ws.createProject(db, await actor(db, admin), { name: 'Other', description: '' });
  assert.deepEqual((await ws.listProjects(db, await actor(db, viewer))).map(project => project.id), [projectId]);
  assert.equal(await ws.getProject(db, await actor(db, viewer), other), null);
  await ws.setProjectAccess(db, await actor(db, admin), projectId, viewer, false);
  assert.equal(await ws.getProject(db, await actor(db, viewer), projectId), null);
}));

test('Editors publish, secrets are cleared, and Viewers can read and download but not publish', () => withDb(async db => {
  const { editor, viewer, projectId } = await team(db);
  const text = (await fixture()).replace('{{token}}', 'real-secret-token');
  const { id, cleared } = await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'Payments API', note: 'First version', text });
  assert.ok(cleared.length >= 1);
  const detail = await ws.getCollection(db, await actor(db, viewer), id);
  assert.equal(detail?.latest.revision, 1);
  assert.deepEqual(detail?.latest.cleared_secrets, cleared);
  const download = await ws.downloadCollection(db, await actor(db, viewer), id);
  assert.ok(download && !download.document.includes('real-secret-token'));
  await assert.rejects(ws.publishNewCollection(db, await actor(db, viewer), { projectId, name: 'X', note: '', text }), /Access denied/);
  await assert.rejects(ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'payments api', note: '', text }), /already has a collection/);
  await assert.rejects(ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'Bad', note: '', text: '{"values":[]}' }), /Postman/);
}));

test('download checks access every time, including after access is removed', () => withDb(async db => {
  const { admin, editor, viewer, projectId } = await team(db);
  const { id } = await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'API', note: '', text: await fixture() });
  assert.ok(await ws.downloadCollection(db, await actor(db, viewer), id, 1));
  assert.equal(await ws.downloadCollection(db, await actor(db, viewer), id, 2), null);
  await ws.setProjectAccess(db, await actor(db, admin), projectId, viewer, false);
  assert.equal(await ws.downloadCollection(db, await actor(db, viewer), id), null);
  assert.equal(await ws.getCollection(db, await actor(db, viewer), id), null);
}));

test('deactivating a member ends their sessions and keeps their published work', () => withDb(async db => {
  const { admin, editor, viewer, projectId } = await team(db);
  const { id } = await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'API', note: '', text: await fixture() });
  const session = await signIn(db, 'editor@example.test', PASSWORD);
  assert.ok(session.ok);
  await ws.setMemberActive(db, await actor(db, admin), editor, false);
  assert.equal(await sessionMember(db, session.token), null);
  assert.equal((await ws.getCollection(db, await actor(db, viewer), id))?.latest.publisher_name, 'Editor');
  await assert.rejects(ws.setMemberActive(db, await actor(db, admin), admin, false), /your own/);
  await assert.rejects(ws.setProjectAccess(db, await actor(db, admin), projectId, editor, true), /Only active members/);
}));

test('Admins add members; emails stay unique; only Admins manage members', () => withDb(async db => {
  const { admin, editor } = await team(db);
  const input = { name: 'New', email: 'New@Example.test', role: 'Viewer', password: 'a-long-initial-password' };
  await ws.addMember(db, await actor(db, admin), input);
  assert.equal((await signIn(db, 'new@example.test', input.password)).ok, true);
  await assert.rejects(ws.addMember(db, await actor(db, admin), input), /already exists/);
  await assert.rejects(ws.addMember(db, await actor(db, editor), { ...input, email: 'other@example.test' }), /Access denied/);
  await assert.rejects(ws.listMembers(db, await actor(db, editor)), /Access denied/);
}));

test('Admins without a project grant cannot see or manage that project', () => withDb(async db => {
  const { admin, projectId } = await team(db);
  const second = await addMember(db, 'Second', 'Admin');
  assert.equal(await ws.getProject(db, await actor(db, second), projectId), null);
  await assert.rejects(ws.projectAccess(db, await actor(db, second), projectId), /Access denied/);
  await assert.rejects(ws.setProjectAccess(db, await actor(db, admin), projectId, admin, false), /your own access/);
}));

test('the activity log records publishing, downloads and access changes for Admins', () => withDb(async db => {
  const { admin, editor, viewer, projectId } = await team(db);
  const { id } = await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'API', note: '', text: await fixture() });
  await ws.downloadCollection(db, await actor(db, viewer), id);
  const actions = (await ws.recentActivity(db, await actor(db, admin))).map(row => `${row.action}:${row.actor_name}`);
  for (const expected of ['project_created:Admin', 'access_granted:Admin', 'collection_published:Editor', 'collection_downloaded:Viewer']) {
    assert.ok(actions.includes(expected), expected);
  }
  await assert.rejects(ws.recentActivity(db, await actor(db, viewer)), /Access denied/);
}));
