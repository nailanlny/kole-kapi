import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db.ts';
import type { Role } from '../domain/access.ts';
import { verifyPassword } from './passwords.ts';

export const SESSION_HOURS = 12;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export interface SessionMember {
  id: string;
  display_name: string;
  email: string;
  role: Role;
  active: boolean;
}

export type SignInResult =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; reason: 'invalid' | 'locked' };

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Signs in with email and password. Unknown emails, wrong passwords and deactivated accounts all
 * get the same answer after the same work, so the answer does not reveal who has an account.
 */
export async function signIn(db: Db, emailInput: unknown, passwordInput: unknown): Promise<SignInResult> {
  const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
  const password = typeof passwordInput === 'string' ? passwordInput : '';
  if (!email || email.length > 254 || !password || password.length > 128) {
    await verifyPassword(null, 'x');
    return { ok: false, reason: 'invalid' };
  }
  const [{ failures }] = await db.query<{ failures: number }>(
    `select count(*)::int as failures from login_attempts
     where email = $1 and not succeeded and attempted_at > now() - make_interval(mins => $2)`,
    [email, LOCK_MINUTES]);
  if (failures >= MAX_FAILED_ATTEMPTS) return { ok: false, reason: 'locked' };

  const [member] = await db.query<{ id: string; password_hash: string | null; active: boolean }>(
    'select id, password_hash, active from members where email = $1', [email]);
  const valid = await verifyPassword(member?.password_hash, password);
  if (!member || !valid || !member.active) {
    await db.query('insert into login_attempts(email, succeeded) values ($1, false)', [email]);
    return { ok: false, reason: 'invalid' };
  }

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
  await db.transaction(async tx => {
    await tx.query('insert into login_attempts(email, succeeded) values ($1, true)', [email]);
    await tx.query('delete from sessions where member_id = $1 and expires_at <= now()', [member.id]);
    await tx.query(
      "insert into sessions(token_hash, member_id, expires_at) values (decode($1, 'hex'), $2, $3)",
      [tokenHash(token), member.id, expiresAt.toISOString()]);
    await tx.query("insert into activity_log(actor_id, action) values ($1, 'sign_in')", [member.id]);
  });
  return { ok: true, token, expiresAt };
}

/** Returns the member for a session token, or null when the session is unknown, expired or deactivated. */
export async function sessionMember(db: Db, token: string | undefined): Promise<SessionMember | null> {
  if (!token || token.length > 100) return null;
  const [member] = await db.query<SessionMember>(
    `select m.id, m.display_name, m.email, m.role, m.active
     from sessions s join members m on m.id = s.member_id
     where s.token_hash = decode($1, 'hex') and s.expires_at > now() and m.active`,
    [tokenHash(token)]);
  return member ?? null;
}

export async function signOut(db: Db, token: string | undefined): Promise<void> {
  if (!token || token.length > 100) return;
  await db.query("delete from sessions where token_hash = decode($1, 'hex')", [tokenHash(token)]);
}
