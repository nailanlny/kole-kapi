'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
import { attempt } from '@/lib/action-result';
import { uuidInput } from '@/domain/inputs';
import { MAX_COLLECTION_BYTES } from '@/domain/collections';
import { UserError } from '@/server/db';
import { startUpdate, publishUpdate, discardUpdate, StaleUpdateError } from '@/server/updates';
import type { FormState } from '@/components/action-form';

export async function uploadUpdate(_: FormState, form: FormData): Promise<FormState> {
  let uploadId = '';
  const result = await attempt(async () => {
    const { db, actor } = await requireActor();
    let collectionId: string;
    try { collectionId = uuidInput(form.get('collectionId')); } catch { throw new UserError('The collection is not valid.'); }
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) throw new UserError('Choose a Postman collection or OpenAPI file first.');
    if (file.size > MAX_COLLECTION_BYTES) throw new UserError('A file can be at most 2 MB.');
    uploadId = await startUpdate(db, actor, { collectionId, text: await file.text(), note: form.get('note') });
  });
  if (result.error) return result;
  redirect(`/updates/${uploadId}`);
}

export async function publishReviewedUpdate(_: FormState, form: FormData): Promise<FormState> {
  let uploadId = '';
  let collectionId = '';
  let stale = 0;
  const result = await attempt(async () => {
    const { db, actor } = await requireActor();
    try { uploadId = uuidInput(form.get('uploadId')); } catch { throw new UserError('This upload is not valid.'); }
    const base = Number(form.get('baseRevision'));
    if (!Number.isInteger(base) || base < 1) throw new UserError('The preview is not valid. Reload the page.');
    const choices: Record<string, string> = {};
    for (const [name, value] of form.entries()) {
      if (name.startsWith('choice:') && typeof value === 'string') choices[name.slice('choice:'.length)] = value;
    }
    const remove = form.getAll('remove').filter((value): value is string => typeof value === 'string');
    try {
      ({ collectionId } = await publishUpdate(db, actor, uploadId, base, { choices, remove }));
    } catch (error) {
      if (error instanceof StaleUpdateError) { stale = error.latest; return; }
      throw error;
    }
  });
  if (result.error) return result;
  if (stale) redirect(`/updates/${uploadId}?stale=${stale}`);
  revalidatePath(`/collections/${collectionId}`);
  redirect(`/collections/${collectionId}?published=1`);
}

export async function discardPendingUpdate(form: FormData) {
  const { db, actor } = await requireActor();
  let uploadId: string;
  try { uploadId = uuidInput(form.get('uploadId')); } catch { redirect('/projects'); }
  const collectionId = await discardUpdate(db, actor, uploadId);
  redirect(collectionId ? `/collections/${collectionId}` : '/projects');
}
