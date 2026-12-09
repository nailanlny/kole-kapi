import type { Role } from './access.ts';

export interface NewMember { name: string; email: string; password: string; role: Role }
export interface ProvisioningGateway {
  createAccount(input: NewMember): Promise<string | null>;
  registerMember(id: string, input: NewMember): Promise<boolean>;
  deleteCreatedAccount(id: string): Promise<boolean>;
}

export type ProvisionResult = { ok: true } | { ok: false; reason: 'account' | 'membership' | 'cleanup'; orphanId?: string };

/** Caller must validate input and authenticate an active Admin before entering. */
export async function provisionMember(input: NewMember, gateway: ProvisioningGateway): Promise<ProvisionResult> {
  const id = await gateway.createAccount(input);
  if (!id) return { ok: false, reason: 'account' };
  if (await gateway.registerMember(id, input)) return { ok: true };
  if (await gateway.deleteCreatedAccount(id)) return { ok: false, reason: 'membership' };
  return { ok: false, reason: 'cleanup', orphanId: id };
}
