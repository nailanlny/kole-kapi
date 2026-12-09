'use server';

import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
import { attempt } from '@/lib/action-result';
import { uuidInput } from '@/domain/inputs';
import { UserError } from '@/server/db';
import * as workspace from '@/server/workspace';
import type { FormState } from '@/components/action-form';

export async function addMember(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { db, actor } = await requireActor(true);
    await workspace.addMember(db, actor, Object.fromEntries(form));
    revalidatePath('/members');
    return { success: 'Member added. Share the initial password with them privately.' };
  });
}

export async function setMemberActive(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { db, actor } = await requireActor(true);
    let memberId: string;
    try { memberId = uuidInput(form.get('memberId')); } catch { throw new UserError('The member is not valid.'); }
    const active = form.get('active') === 'true';
    await workspace.setMemberActive(db, actor, memberId, active);
    revalidatePath('/members');
    return { success: active ? 'Member activated.' : 'Member deactivated and signed out. Their published work stays.' };
  });
}
