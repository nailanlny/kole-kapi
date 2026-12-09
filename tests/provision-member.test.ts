import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provisionMember, type NewMember, type ProvisioningGateway } from '../src/domain/provision-member.ts';

const input: NewMember = { name: 'Editor', email: 'editor@example.test', role: 'Editor', password: 'example-password-123' };

test('existing accounts are never removed when account creation fails', async () => {
  const gateway: ProvisioningGateway = {
    async createAccount() { return null; },
    async registerMember() { assert.fail('must not register'); },
    async deleteCreatedAccount() { assert.fail('must not delete'); },
  };
  assert.deepEqual(await provisionMember(input, gateway), { ok: false, reason: 'account' });
});
test('membership failure compensates only the account created by this operation', async () => {
  const deleted: string[] = [];
  const result = await provisionMember(input, {
    async createAccount() { return 'new-user'; },
    async registerMember(id) { assert.equal(id, 'new-user'); return false; },
    async deleteCreatedAccount(id) { deleted.push(id); return true; },
  });
  assert.deepEqual(result, { ok: false, reason: 'membership' });
  assert.deepEqual(deleted, ['new-user']);
});
test('cleanup failure is reported for operator recovery', async () => {
  assert.deepEqual(await provisionMember(input, {
    async createAccount() { return 'orphan-user'; },
    async registerMember() { return false; },
    async deleteCreatedAccount() { return false; },
  }), { ok: false, reason: 'cleanup', orphanId: 'orphan-user' });
});
test('successful provisioning does not delete the new account', async () => {
  assert.deepEqual(await provisionMember(input, {
    async createAccount() { return 'new-user'; },
    async registerMember() { return true; },
    async deleteCreatedAccount() { assert.fail('must not delete'); },
  }), { ok: true });
});
