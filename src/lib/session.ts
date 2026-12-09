import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { database } from './db';
import { sessionMember } from '@/server/auth';
import { loadActor, type Actor } from '@/server/workspace';
import { canAccess } from '@/domain/access';
import type { Db } from '@/server/db';

export const SESSION_COOKIE = 'kk_session';

/** Secure cookies need HTTPS. Internal installs on plain HTTP set KOLE_PUBLIC_URL to an http:// address. */
export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: (process.env.KOLE_PUBLIC_URL ?? '').startsWith('https://'),
  path: '/',
};

/** Loads the signed-in member and their grants from the database on every request. */
export async function requireActor(admin = false): Promise<{ db: Db; actor: Actor }> {
  const db = await database();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const member = await sessionMember(db, token);
  if (!member) redirect('/login');
  const actor = await loadActor(db, member);
  if (admin && !canAccess(actor, 'manageMembers')) redirect('/projects');
  return { db, actor };
}
