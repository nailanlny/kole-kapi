import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectInput, memberInput, uuidInput } from '../src/domain/inputs.ts';

test('project fields are trimmed and bounded', () => {
  assert.deepEqual(projectInput({ name: ' Billing ', description: ' API ' }), { name: 'Billing', description: 'API' });
  for (const name of ['', ' ', 'x'.repeat(121)]) assert.throws(() => projectInput({ name, description: '' }));
  assert.throws(() => projectInput({ name: 'Billing', description: 'x'.repeat(2001) }));
});
test('member input rejects unknown roles and weak or missing passwords', () => {
  const input = { name: ' Editor ', email: 'EDITOR@example.test', role: 'Editor', password: 'a-long-password-123' };
  assert.equal(memberInput(input).email, 'editor@example.test');
  assert.equal(memberInput(input).name, 'Editor');
  for (const change of [{ role: 'Owner' }, { password: 'short' }, { email: 'bad' }, { name: '' }]) {
    assert.throws(() => memberInput({ ...input, ...change }));
  }
});
test('IDs must be valid UUIDs', () => {
  assert.equal(uuidInput('10000000-0000-4000-8000-000000000001'), '10000000-0000-4000-8000-000000000001');
  for (const id of ['', '../admin', 'x']) assert.throws(() => uuidInput(id));
});
