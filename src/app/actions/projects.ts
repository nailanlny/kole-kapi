'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
import { attempt } from '@/lib/action-result';
import { uuidInput } from '@/domain/inputs';
import { UserError } from '@/server/db';
import * as workspace from '@/server/workspace';
import type { FormState } from '@/components/action-form';

export async function createProject(_: FormState, form: FormData): Promise<FormState> {
  let id = '';
  const result = await attempt(async () => {
    const { db, actor } = await requireActor(true);
    id = await workspace.createProject(db, actor, Object.fromEntries(form));
  });
  if (result.error) return result;
  revalidatePath('/projects');
  redirect(`/projects/${id}`);
}

export async function setProjectAccess(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { db, actor } = await requireActor(true);
    let projectId: string, memberId: string;
    try { projectId = uuidInput(form.get('projectId')); memberId = uuidInput(form.get('memberId')); }
    catch { throw new UserError('The project or member is not valid.'); }
    const enabled = form.get('enabled') === 'true';
    await workspace.setProjectAccess(db, actor, projectId, memberId, enabled);
    revalidatePath(`/projects/${projectId}`);
    return { success: enabled ? 'Access given.' : 'Access removed.' };
  });
}
