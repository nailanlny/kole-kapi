'use client';

import { useActionState, type ReactNode } from 'react';

export type FormState = { error?: string; success?: string };

export function ActionForm({ action, children, label, disabled = false }: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  children: ReactNode;
  label: string;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return <form action={formAction} className="action-form">
    <fieldset disabled={pending || disabled}>{children}
      <button type="submit" disabled={pending || disabled}>{pending ? 'Saving…' : label}</button>
    </fieldset>
    {state.error && <p className="notice error" role="alert">{state.error}</p>}
    {state.success && <p className="notice success" role="status">{state.success}</p>}
  </form>;
}
