import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccess, requireAccess } from '../src/domain/access.ts';

const member = (role: string, active = true) => ({ id: 'member-1', role, active });
const grant = [{ memberId: 'member-1', projectId: 'project-1' }];

test('anonymous, inactive, and unknown roles are denied for every action', () => {
  for (const actor of [null, member('Admin', false), member('Owner')]) {
    for (const action of ['manageMembers', 'createProject', 'read', 'download', 'upload', 'publish']) {
      assert.equal(canAccess(actor, action, 'project-1', grant), false);
    }
  }
});

test('only Admin can manage members and create projects', () => {
  for (const role of ['Admin', 'Editor', 'Viewer']) {
    for (const action of ['manageMembers', 'createProject']) {
      assert.equal(canAccess(member(role), action), role === 'Admin');
    }
  }
});

test('project read and download require an explicit grant, including Admin', () => {
  for (const role of ['Admin', 'Editor', 'Viewer']) {
    for (const action of ['read', 'download']) {
      assert.equal(canAccess(member(role), action, 'project-1', grant), true);
      assert.equal(canAccess(member(role), action, 'project-2', grant), false);
      assert.equal(canAccess(member(role), action, undefined, grant), false);
      assert.equal(canAccess({ ...member(role), id: 'other' }, action, 'project-1', grant), false);
    }
  }
});

test('only Editor and Admin with project access can upload and publish', () => {
  for (const role of ['Admin', 'Editor', 'Viewer']) {
    for (const action of ['upload', 'publish']) {
      assert.equal(canAccess(member(role), action, 'project-1', grant), role !== 'Viewer');
      assert.equal(canAccess(member(role), action, 'project-2', grant), false);
    }
  }
});

test('deactivation blocks subsequent operations even with retained grants', () => {
  const actor = member('Editor');
  requireAccess(actor, 'download', 'project-1', grant);
  actor.active = false;
  assert.throws(() => requireAccess(actor, 'download', 'project-1', grant), { message: 'Access denied.' });
  assert.equal(grant.length, 1);
});

test('unknown actions fail closed', () => {
  assert.equal(canAccess(member('Admin'), 'deleteWorkspace', 'project-1', grant), false);
});
