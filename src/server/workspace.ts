import { requireAccess, canAccess, type Action, type Role, type ProjectGrant } from '../domain/access.ts';
import { parseCollection } from '../domain/collections.ts';
import { clearSecrets } from '../domain/secrets.ts';
import { readCollectionUpload } from '../domain/openapi.ts';
import { summarizeChange, type ChangeSummary } from '../domain/change-summary.ts';
import { memberInput, projectInput } from '../domain/inputs.ts';
import { hashPassword } from './passwords.ts';
import { UserError, isUniqueViolation, type Db } from './db.ts';
import type { SessionMember } from './auth.ts';

/** A signed-in member with project grants loaded fresh for this request. */
export interface Actor extends SessionMember {
  grants: ProjectGrant[];
}

export async function loadActor(db: Db, member: SessionMember): Promise<Actor> {
  const rows = await db.query<{ project_id: string }>('select project_id from project_members where member_id = $1', [member.id]);
  return { ...member, grants: rows.map(row => ({ memberId: member.id, projectId: row.project_id })) };
}

/** Turns an input validation error into a message for the person who sent it. */
function valid<T>(read: () => T): T {
  try { return read(); } catch (error) { throw new UserError((error as Error).message); }
}

const can = (actor: Actor, action: Action, projectId?: string) => canAccess(actor, action, projectId, actor.grants);
const need = (actor: Actor, action: Action, projectId?: string) => requireAccess(actor, action, projectId, actor.grants);

async function log(db: Db, actor: Actor, action: string, projectId: string | null, targetId: string | null, details: object = {}) {
  await db.query('insert into activity_log(actor_id, action, project_id, target_id, details) values ($1, $2, $3, $4, $5::text::jsonb)',
    [actor.id, action, projectId, targetId, JSON.stringify(details)]);
}

// Projects

export interface Project { id: string; name: string; description: string }

export async function listProjects(db: Db, actor: Actor): Promise<Project[]> {
  const ids = actor.grants.filter(grant => can(actor, 'read', grant.projectId)).map(grant => grant.projectId);
  if (!ids.length) return [];
  return db.query<Project>('select id, name, description from projects where id = any($1::uuid[]) order by created_at desc', [ids]);
}

/** Returns null both when the project does not exist and when the actor has no access to it. */
export async function getProject(db: Db, actor: Actor, id: string): Promise<Project | null> {
  if (!can(actor, 'read', id)) return null;
  const [project] = await db.query<Project>('select id, name, description from projects where id = $1', [id]);
  return project ?? null;
}

export async function createProject(db: Db, actor: Actor, input: Record<string, unknown>): Promise<string> {
  need(actor, 'createProject');
  const { name, description } = valid(() => projectInput(input));
  return db.transaction(async tx => {
    const [{ id }] = await tx.query<{ id: string }>(
      'insert into projects(name, description, created_by) values ($1, $2, $3) returning id', [name, description, actor.id]);
    await tx.query('insert into project_members(project_id, member_id) values ($1, $2)', [id, actor.id]);
    await log(tx, actor, 'project_created', id, id, { name });
    return id;
  });
}

export interface AccessRow { id: string; display_name: string; role: Role; active: boolean; has_access: boolean }

export async function projectAccess(db: Db, actor: Actor, projectId: string): Promise<AccessRow[]> {
  need(actor, 'manageMembers');
  need(actor, 'read', projectId);
  return db.query<AccessRow>(
    `select m.id, m.display_name, m.role, m.active, (pm.member_id is not null) as has_access
     from members m left join project_members pm on pm.member_id = m.id and pm.project_id = $1
     order by m.display_name limit 500`, [projectId]);
}

export async function setProjectAccess(db: Db, actor: Actor, projectId: string, memberId: string, enabled: boolean) {
  need(actor, 'manageMembers');
  need(actor, 'read', projectId);
  if (memberId === actor.id && !enabled) throw new UserError('You cannot remove your own access.');
  await db.transaction(async tx => {
    if (enabled) {
      const [member] = await tx.query<{ active: boolean }>('select active from members where id = $1', [memberId]);
      if (!member?.active) throw new UserError('Only active members can be given access.');
      await tx.query('insert into project_members(project_id, member_id) values ($1, $2) on conflict do nothing', [projectId, memberId]);
    } else {
      await tx.query('delete from project_members where project_id = $1 and member_id = $2', [projectId, memberId]);
    }
    await log(tx, actor, enabled ? 'access_granted' : 'access_revoked', projectId, memberId);
  });
}

// Members

export interface MemberRow { id: string; display_name: string; email: string; role: Role; active: boolean }

export async function listMembers(db: Db, actor: Actor): Promise<MemberRow[]> {
  need(actor, 'manageMembers');
  return db.query<MemberRow>('select id, display_name, email, role, active from members order by created_at limit 500');
}

export async function addMember(db: Db, actor: Actor, input: Record<string, unknown>): Promise<string> {
  need(actor, 'manageMembers');
  const { name, email, role, password } = valid(() => memberInput(input));
  const hash = await hashPassword(password);
  try {
    return await db.transaction(async tx => {
      const [{ id }] = await tx.query<{ id: string }>(
        'insert into members(display_name, email, role, password_hash) values ($1, $2, $3, $4) returning id', [name, email, role, hash]);
      await log(tx, actor, 'member_added', null, id, { role });
      return id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new UserError('A member with this email already exists.');
    throw error;
  }
}

/** Deactivating ends every session of that member immediately. Their published work stays. */
export async function setMemberActive(db: Db, actor: Actor, memberId: string, active: boolean) {
  need(actor, 'manageMembers');
  if (memberId === actor.id) throw new UserError('You cannot change your own status.');
  await db.transaction(async tx => {
    const updated = await tx.query('update members set active = $2 where id = $1 returning id', [memberId, active]);
    if (!updated.length) throw new UserError('Member not found.');
    if (!active) await tx.query('delete from sessions where member_id = $1', [memberId]);
    await log(tx, actor, active ? 'member_activated' : 'member_deactivated', null, memberId);
  });
}

// Collections

export interface CollectionRow { id: string; name: string; project_id: string; latest_revision: number }
export interface RevisionRow {
  revision: number; change_note: string; published_at: Date; publisher_name: string; cleared_secrets: string[];
}

export async function listCollections(db: Db, actor: Actor, projectId: string): Promise<CollectionRow[]> {
  need(actor, 'read', projectId);
  return db.query<CollectionRow>(
    `select c.id, c.name, c.project_id, max(r.revision)::int as latest_revision
     from collections c join collection_revisions r on r.collection_id = c.id
     where c.project_id = $1 group by c.id order by c.name`, [projectId]);
}

export const MAX_NOTE = 2000;

/** Validates the upload, clears secrets, and publishes it as revision 1 of a new collection. */
export async function publishNewCollection(db: Db, actor: Actor,
  input: { projectId: string; name: unknown; note: unknown; text: string }): Promise<{ id: string; cleared: string[] }> {
  need(actor, 'publish', input.projectId);
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 120) throw new UserError('The collection name must be 1 to 120 characters.');
  const note = typeof input.note === 'string' ? input.note.trim() : '';
  if (note.length > MAX_NOTE) throw new UserError(`The change note can be at most ${MAX_NOTE} characters.`);
  let parsed;
  try { parsed = readCollectionUpload(input.text).document; }
  catch (error) { throw new UserError((error as Error).message); }
  const { document, cleared } = clearSecrets(parsed);
  try {
    return await db.transaction(async tx => {
      const [{ id }] = await tx.query<{ id: string }>(
        'insert into collections(project_id, name) values ($1, $2) returning id', [input.projectId, name]);
      await tx.query(
        `insert into collection_revisions(collection_id, revision, document, change_note, published_by, publisher_name, cleared_secrets)
         values ($1, 1, $2, $3, $4, $5, $6::text::jsonb)`,
        [id, JSON.stringify(document), note, actor.id, actor.display_name, JSON.stringify(cleared)]);
      await log(tx, actor, 'collection_published', input.projectId, id, { revision: 1, cleared: cleared.length });
      return { id, cleared };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new UserError('This project already has a collection with that name.');
    throw error;
  }
}

export interface CollectionDetail {
  collection: { id: string; name: string; project_id: string };
  latest: RevisionRow & { document: string };
  /** Newest first. `summary` compares a revision with the one before it; null for revision 1 and older ones. */
  history: (RevisionRow & { summary: ChangeSummary | null })[];
}

/** How many recent revisions get a change summary. Each one parses two documents of up to 2 MB. */
export const SUMMARY_REVISIONS = 20;

export async function getCollection(db: Db, actor: Actor, id: string): Promise<CollectionDetail | null> {
  const [collection] = await db.query<CollectionDetail['collection']>('select id, name, project_id from collections where id = $1', [id]);
  if (!collection || !can(actor, 'read', collection.project_id)) return null;
  const history = await db.query<RevisionRow>(
    `select revision, change_note, published_at, publisher_name, cleared_secrets
     from collection_revisions where collection_id = $1 order by revision desc`, [id]);
  if (!history.length) return null;
  const latestRevision = history[0].revision;
  const documents = new Map((await db.query<{ revision: number; document: string }>(
    'select revision, document from collection_revisions where collection_id = $1 and revision >= $2',
    [id, latestRevision - SUMMARY_REVISIONS])).map(row => [row.revision, row.document]));
  const parsed = new Map<number, ReturnType<typeof parseCollection>>();
  const load = (revision: number) => {
    const text = documents.get(revision);
    if (text === undefined) return undefined;
    if (!parsed.has(revision)) parsed.set(revision, parseCollection(text));
    return parsed.get(revision);
  };
  const withSummaries = history.map(row => {
    if (row.revision > latestRevision - SUMMARY_REVISIONS) {
      const before = load(row.revision - 1);
      const after = load(row.revision);
      if (before && after) return { ...row, summary: summarizeChange(before, after) };
    }
    return { ...row, summary: null };
  });
  return { collection, latest: { ...history[0], document: documents.get(latestRevision)! }, history: withSummaries };
}

/** Checks access on every call and logs the download. Returns null when missing or not allowed. */
export async function downloadCollection(db: Db, actor: Actor, id: string, revision?: number) {
  const [collection] = await db.query<{ name: string; project_id: string }>('select name, project_id from collections where id = $1', [id]);
  if (!collection || !can(actor, 'download', collection.project_id)) return null;
  const [row] = revision === undefined
    ? await db.query<{ document: string; revision: number }>(
      'select document, revision from collection_revisions where collection_id = $1 order by revision desc limit 1', [id])
    : await db.query<{ document: string; revision: number }>(
      'select document, revision from collection_revisions where collection_id = $1 and revision = $2', [id, revision]);
  if (!row) return null;
  await log(db, actor, 'collection_downloaded', collection.project_id, id, { revision: row.revision });
  return { name: collection.name, ...row };
}

// Activity log (MVP-22)

export interface ActivityRow {
  at: Date; action: string; actor_name: string | null; project_name: string | null; target_name: string | null; details: Record<string, unknown>;
}

export async function recentActivity(db: Db, actor: Actor, limit = 200): Promise<ActivityRow[]> {
  need(actor, 'manageMembers');
  return db.query<ActivityRow>(
    `select a.at, a.action, actor.display_name as actor_name, p.name as project_name,
       coalesce(target_member.display_name, target_collection.name, target_environment.name, target_project.name) as target_name, a.details
     from activity_log a
     left join members actor on actor.id = a.actor_id
     left join projects p on p.id = a.project_id
     left join members target_member on target_member.id = a.target_id
     left join collections target_collection on target_collection.id = a.target_id
     left join environments target_environment on target_environment.id = a.target_id
     left join projects target_project on target_project.id = a.target_id
     order by a.at desc, a.id desc limit $1`, [Math.min(Math.max(limit, 1), 1000)]);
}
