'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
import { attempt } from '@/lib/action-result';
import { uuidInput } from '@/domain/inputs';
import { MAX_COLLECTION_BYTES } from '@/domain/collections';
import { UserError } from '@/server/db';
import * as workspace from '@/server/workspace';
import type { FormState } from '@/components/action-form';

export async function publishCollection(_: FormState, form: FormData): Promise<FormState> {
  let id = '';
  let projectId = '';
  const result = await attempt(async () => {
    const { db, actor } = await requireActor();
    try { projectId = uuidInput(form.get('projectId')); } catch { throw new UserError('The project is not valid.'); }
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) throw new UserError('Choose a Postman collection or OpenAPI file first.');
    if (file.size > MAX_COLLECTION_BYTES) throw new UserError('A file can be at most 2 MB.');
    ({ id } = await workspace.publishNewCollection(db, actor, {
      projectId, name: form.get('name'), note: form.get('note'), text: await file.text(),
    }));
  });
  if (result.error) return result;
  revalidatePath(`/projects/${projectId}`);
  redirect(`/collections/${id}`);
}
