'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { database } from '@/lib/db';
import { SESSION_COOKIE, cookieOptions } from '@/lib/session';
import { signIn, signOut, LOCK_MINUTES } from '@/server/auth';
import type { FormState } from '@/components/action-form';

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const result = await signIn(await database(), form.get('email'), form.get('password'));
  if (!result.ok) {
    return { error: result.reason === 'locked'
      ? `Too many attempts. Please wait ${LOCK_MINUTES} minutes and try again.`
      : 'The email or password is not correct, or the account is not active.' };
  }
  (await cookies()).set(SESSION_COOKIE, result.token, { ...cookieOptions, expires: result.expiresAt });
  redirect('/projects');
}

export async function logout() {
  const store = await cookies();
  await signOut(await database(), store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  redirect('/login');
}
