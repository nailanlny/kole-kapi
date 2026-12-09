import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDb, addMember, PASSWORD } from './helpers.ts';
import { signIn, sessionMember, signOut, MAX_FAILED_ATTEMPTS } from '../src/server/auth.ts';
import { hashPassword, verifyPassword } from '../src/server/passwords.ts';

test('password hashes are salted and verify only the right password', async () => {
  const [first, second] = [await hashPassword('one password'), await hashPassword('one password')];
  assert.notEqual(first, second);
  assert.ok(first.startsWith('scrypt$'));
  assert.equal(await verifyPassword(first, 'one password'), true);
  assert.equal(await verifyPassword(first, 'another password'), false);
  assert.equal(await verifyPassword(null, 'one password'), false);
  assert.equal(await verifyPassword('not-a-hash', 'one password'), false);
});

test('a correct sign-in creates a session; only its hash is stored', () => withDb(async db => {
  const id = await addMember(db, 'Ana', 'Editor');
  const result = await signIn(db, '  ANA@example.test ', PASSWORD);
  assert.ok(result.ok);
  assert.equal((await sessionMember(db, result.token))?.id, id);
  const stored = await db.query<{ hex: string }>("select encode(token_hash, 'hex') as hex from sessions");
  assert.equal(stored.length, 1);
  assert.ok(!stored[0].hex.includes(Buffer.from(result.token).toString('hex')));
  await signOut(db, result.token);
  assert.equal(await sessionMember(db, result.token), null);
}));

test('unknown email, wrong password, no password and deactivated accounts get the same answer', () => withDb(async db => {
  await addMember(db, 'Ana', 'Editor');
  await addMember(db, 'Sso', 'Viewer', { password: false });
  await addMember(db, 'Gone', 'Viewer', { active: false });
  for (const [email, password] of [['nobody@example.test', PASSWORD], ['ana@example.test', 'wrong'],
    ['sso@example.test', PASSWORD], ['gone@example.test', PASSWORD], ['', ''], [42, null]] as const) {
    assert.deepEqual(await signIn(db, email, password), { ok: false, reason: 'invalid' });
  }
}));

test('repeated failures lock the email for a while, also for unknown emails', () => withDb(async db => {
  await addMember(db, 'Ana', 'Editor');
  for (const email of ['ana@example.test', 'nobody@example.test']) {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await signIn(db, email, 'wrong');
    assert.deepEqual(await signIn(db, email, PASSWORD), { ok: false, reason: 'locked' });
  }
  await db.query("update login_attempts set attempted_at = now() - interval '16 minutes'");
  assert.equal((await signIn(db, 'ana@example.test', PASSWORD)).ok, true);
}));

test('expired sessions and deactivated members are rejected at once', () => withDb(async db => {
  const id = await addMember(db, 'Ana', 'Editor');
  const result = await signIn(db, 'ana@example.test', PASSWORD);
  assert.ok(result.ok);
  await db.query('update members set active = false where id = $1', [id]);
  assert.equal(await sessionMember(db, result.token), null);
  await db.query('update members set active = true where id = $1', [id]);
  await db.query("update sessions set created_at = now() - interval '2 days', expires_at = now() - interval '1 second'");
  assert.equal(await sessionMember(db, result.token), null);
  assert.equal(await sessionMember(db, undefined), null);
  assert.equal(await sessionMember(db, 'x'.repeat(500)), null);
}));

test('sign-ins are written to the activity log', () => withDb(async db => {
  await addMember(db, 'Ana', 'Editor');
  await signIn(db, 'ana@example.test', PASSWORD);
  assert.equal((await db.query("select * from activity_log where action = 'sign_in'")).length, 1);
}));
