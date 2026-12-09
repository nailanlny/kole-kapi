import 'server-only';
import { AccessDeniedError } from '@/domain/access';
import { UserError } from '@/server/db';
import type { FormState } from '@/components/action-form';

/** Runs an action and turns expected failures into a message. Unexpected errors are logged, not shown. */
export async function attempt(run: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await run()) ?? {};
  } catch (error) {
    if (error instanceof UserError || error instanceof AccessDeniedError) return { error: error.message };
    console.error('action_failed', error);
    return { error: 'Something went wrong. Please try again.' };
  }
}
