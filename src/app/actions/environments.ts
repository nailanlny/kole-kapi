'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireActor } from '@/lib/session';
import { attempt } from '@/lib/action-result';
import { uuidInput } from '@/domain/inputs';
import { MAX_ENVIRONMENT_BYTES } from '@/domain/environments';
import { UserError } from '@/server/db';
import { StaleUpdateError } from '@/server/updates';
import * as envs from '@/server/environments';
import type { FormState } from '@/components/action-form';

async function readFile(form: FormData) {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) throw new UserError('Choose an environment JSON file first.');
  if (file.size > MAX_ENVIRONMENT_BYTES) throw new UserError('An environment can be at most 512 KB.');
  return file.text();
}

function id(form: FormData, field: string, what: string) {
  try { return uuidInput(form.get(field)); } catch { throw new UserError(`The ${what} is not valid.`); }
}

export async function publishEnvironment(_: FormState, form: FormData): Promise<FormState> {
  let environmentId = '';
  let projectId = '';
  const result = await attempt(async () => {
    const { db, actor } = await requireActor();
    projectId = id(form, 'projectId', 'project');
    ({ id: environmentId } = await envs.publishNewEnvironment(db, actor, {
      projectId, name: form.get('name'), note: form.get('note'), text: await readFile(form),
    }));
  });
  if (result.error) return result;
  revalidatePath(`/projects/${projectId}`);
  redirect(`/environments/${environmentId}`);
}

export async function uploadEnvironmentUpdate(_: FormState, form: FormData): Promise<FormState> {
  let uploadId = '';
  const result = await attempt(async () => {
    const { db, actor } = await requireActor();
    uploadId = await envs.startEnvironmentUpdate(db, actor, {
      environmentId: id(form, 'environmentId', 'environment'), text: await readFile(form), note: form.get('note'),
    });
  });
  if (result.error) return result;
  redirect(`/environment-updates/${uploadId}`);
}

export async function publishReviewedEnvironment(_: FormState, form: FormData): Promise<FormState> {
  let uploadId = '';
  let environmentId = '';
  let stale = 0;
  const result = await attempt(async () => {
    const { db, actor } = await requireActor();
    uploadId = id(form, 'uploadId', 'upload');
    const base = Number(form.get('baseRevision'));
    if (!Number.isInteger(base) || base < 1) throw new UserError('The preview is not valid. Reload the page.');
    try {
      ({ environmentId } = await envs.publishEnvironmentUpdate(db, actor, uploadId, base));
    } catch (error) {
      if (error instanceof StaleUpdateError) { stale = error.latest; return; }
      throw error;
    }
  });
  if (result.error) return result;
  if (stale) redirect(`/environment-updates/${uploadId}?stale=${stale}`);
  revalidatePath(`/environments/${environmentId}`);
  redirect(`/environments/${environmentId}?published=1`);
}

export async function discardEnvironment(form: FormData) {
  const { db, actor } = await requireActor();
  let uploadId: string;
  try { uploadId = uuidInput(form.get('uploadId')); } catch { redirect('/projects'); }
  const environmentId = await envs.discardEnvironmentUpdate(db, actor, uploadId);
  redirect(environmentId ? `/environments/${environmentId}` : '/projects');
}
