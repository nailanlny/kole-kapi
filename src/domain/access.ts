export type Role = 'Admin' | 'Editor' | 'Viewer';
export type Action = 'manageMembers' | 'createProject' | 'read' | 'download' | 'upload' | 'publish';

export interface Member {
  readonly id: string;
  readonly role: string;
  readonly active: boolean;
}

export interface ProjectGrant {
  readonly memberId: string;
  readonly projectId: string;
}

/**
 * Server-side policy for a single workspace.
 * Load the member and grants from trusted storage on EVERY operation.
 * Never accept these values from request bodies or stale role claims.
 * Admin includes Editor abilities but still needs a project grant.
 * Resource ownership is independent of uploader status.
 */
export function canAccess(
  member: Member | null | undefined,
  action: string,
  projectId?: string,
  grants: readonly ProjectGrant[] = [],
): boolean {
  if (!member || member.active !== true || !member.id) return false;
  if (!['Admin', 'Editor', 'Viewer'].includes(member.role)) return false;

  if (action === 'manageMembers' || action === 'createProject') {
    return member.role === 'Admin';
  }

  if (!projectId || !grants.some(grant =>
    grant.memberId === member.id && grant.projectId === projectId,
  )) return false;

  if (action === 'read' || action === 'download') return true;
  if (action === 'upload' || action === 'publish') {
    return member.role === 'Admin' || member.role === 'Editor';
  }
  return false;
}

export class AccessDeniedError extends Error {
  constructor() {
    super('Access denied.');
    this.name = 'AccessDeniedError';
  }
}

export function requireAccess(
  member: Member | null | undefined,
  action: string,
  projectId?: string,
  grants: readonly ProjectGrant[] = [],
): void {
  if (!canAccess(member, action, projectId, grants)) throw new AccessDeniedError();
}
