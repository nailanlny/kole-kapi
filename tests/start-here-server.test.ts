import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDb, addMember } from './helpers.ts';
import type { Db } from '../src/server/db.ts';
import * as ws from '../src/server/workspace.ts';
import * as envs from '../src/server/environments.ts';
import { startHere } from '../src/server/start-here.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';

async function actor(db: Db, id: string) {
  const [member] = await db.query<{ id: string; display_name: string; email: string; role: 'Admin' | 'Editor' | 'Viewer'; active: boolean }>(
    'select id, display_name, email, role, active from members where id = $1', [id]);
  return ws.loadActor(db, member);
}

test('the start-here page shows the latest files and what a new member must fill in', () => withDb(async db => {
  const admin = await addMember(db, 'Admin', 'Admin');
  const editor = await addMember(db, 'Editor', 'Editor');
  const newcomer = await addMember(db, 'Newcomer', 'Viewer');
  const outsider = await addMember(db, 'Outsider', 'Viewer');
  const projectId = await ws.createProject(db, await actor(db, admin), { name: 'Payments', description: '' });
  for (const id of [editor, newcomer]) await ws.setProjectAccess(db, await actor(db, admin), projectId, id, true);

  const text = JSON.stringify({ info: { name: 'Payments API', schema }, item: [{
    name: 'Create', request: { method: 'POST', url: '{{baseUrl}}/payments', header: [{ key: 'Authorization', value: 'Bearer real-token-123' }] },
  }, { name: 'List', request: { method: 'GET', url: '{{baseUrl}}/payments?tenant={{tenantId}}' } }] });
  await ws.publishNewCollection(db, await actor(db, editor), { projectId, name: 'Payments API', note: '', text });
  await envs.publishNewEnvironment(db, await actor(db, editor), { projectId, note: '', text: JSON.stringify({
    name: 'Development', values: [{ key: 'baseUrl', value: 'https://dev.example.internal' }, { key: 'token', value: 'secret-dev-value' }],
  }) });

  const page = await startHere(db, await actor(db, newcomer), projectId);
  assert.deepEqual(page.collections.map(row => [row.name, row.revision, row.requests, row.cleared]),
    [['Payments API', 1, 2, ['Create: header Authorization']]]);
  assert.deepEqual(page.environments.map(row => [row.name, row.revision, row.variables]), [['Development', 1, 2]]);
  assert.deepEqual(page.checklist.needs, [
    { name: 'tenantId', usedBy: ['Payments API'], fillIn: [], missing: true },
    { name: 'token', usedBy: [], fillIn: ['Development'], missing: false },
  ]);
  assert.equal(page.checklist.ready, 1);
  assert.ok(!JSON.stringify(page).includes('secret-dev-value') && !JSON.stringify(page).includes('real-token-123'));

  await assert.rejects(startHere(db, await actor(db, outsider), projectId), /Access denied/);
}));
