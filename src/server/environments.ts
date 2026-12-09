/**
 * Stage 3 on the server (MVP-16 to MVP-18): environments per project, full-version updates with a preview,
 * history and downloads. Same access rules as collections; every action checks access.
 */
import { canAccess, requireAccess } from '../domain/access.ts';
import { parseEnvironment, clearEnvironmentSecrets, diffEnvironments, type EnvironmentDiff, type EnvironmentDocument } from '../domain/environments.ts';
import { UserError, isUniqueViolation, type Db } from './db.ts';
import { MAX_NOTE, type Actor } from './workspace.ts';
import { StaleUpdateError, PENDING_HOURS } from './updates.ts';

const can = (actor: Actor, action: 'read' | 'download' | 'upload' | 'publish', projectId: string) =>
  canAccess(actor, action, projectId, actor.grants);

function readNote(note: unknown) {
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > MAX_NOTE) throw new UserError(`The change note can be at most ${MAX_NOTE} characters.`);
  return text;
}

function readFile(text: string) {
  let parsed: EnvironmentDocument;
  try { parsed = parseEnvironment(text); } catch (error) { throw new UserError((error as Error).message); }
  return clearEnvironmentSecrets(parsed);
}

async function log(db: Db, actor: Actor, action: string, projectId: string, environmentId: string, details: object) {
  await db.query('insert into activity_log(actor_id, action, project_id, target_id, details) values ($1, $2, $3, $4, $5::text::jsonb)',
    [actor.id, action, projectId, environmentId, JSON.stringify(details)]);
}

export interface EnvironmentRow { id: string; name: string; latest_revision: number; variables: number }

export async function listEnvironments(db: Db, actor: Actor, projectId: string): Promise<EnvironmentRow[]> {
  requireAccess(actor, 'read', projectId, actor.grants);
  return db.query<EnvironmentRow>(
    `select e.id, e.name, r.revision as latest_revision, jsonb_array_length(r.document::jsonb -> 'values') as variables
     from environments e
     join lateral (select revision, document from environment_revisions where environment_id = e.id order by revision desc limit 1) r on true
     where e.project_id = $1 order by e.name`, [projectId]);
}

/** MVP-16: creates an environment from its first upload, published as revision 1. */
export async function publishNewEnvironment(db: Db, actor: Actor,
  input: { projectId: string; name?: unknown; note: unknown; text: string }): Promise<{ id: string; cleared: string[] }> {
  requireAccess(actor, 'publish', input.projectId, actor.grants);
  const note = readNote(input.note);
  const { document, cleared } = readFile(input.text);
  const name = (typeof input.name === 'string' && input.name.trim() ? input.name : document.name).trim();
  if (!name || name.length > 120) throw new UserError('The environment name must be 1 to 120 characters.');
  try {
    return await db.transaction(async tx => {
      const [{ id }] = await tx.query<{ id: string }>(
        'insert into environments(project_id, name) values ($1, $2) returning id', [input.projectId, name]);
      await tx.query(
        `insert into environment_revisions(environment_id, revision, document, change_note, published_by, publisher_name, cleared_secrets)
         values ($1, 1, $2, $3, $4, $5, $6::text::jsonb)`,
        [id, JSON.stringify(document), note, actor.id, actor.display_name, JSON.stringify(cleared)]);
      await log(tx, actor, 'environment_published', input.projectId, id, { revision: 1, cleared: cleared.length });
      return { id, cleared };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new UserError('This project already has an environment with that name.');
    throw error;
  }
}

async function environmentFor(db: Db, actor: Actor, id: string) {
  const [environment] = await db.query<{ id: string; name: string; project_id: string }>(
    'select id, name, project_id from environments where id = $1', [id]);
  if (!environment || !can(actor, 'read', environment.project_id)) return null;
  return environment;
}

export interface EnvironmentRevision {
  revision: number; change_note: string; published_at: Date; publisher_name: string; cleared_secrets: string[];
}

export async function getEnvironment(db: Db, actor: Actor, id: string) {
  const environment = await environmentFor(db, actor, id);
  if (!environment) return null;
  const history = await db.query<EnvironmentRevision>(
    `select revision, change_note, published_at, publisher_name, cleared_secrets
     from environment_revisions where environment_id = $1 order by revision desc`, [id]);
  if (!history.length) return null;
  const [{ document }] = await db.query<{ document: string }>(
    'select document from environment_revisions where environment_id = $1 and revision = $2', [id, history[0].revision]);
  return { environment, latest: { ...history[0], document: JSON.parse(document) as EnvironmentDocument }, history };
}

/** MVP-18: any member with access downloads the latest or an earlier version. Every download is logged. */
export async function downloadEnvironment(db: Db, actor: Actor, id: string, revision?: number) {
  const environment = await environmentFor(db, actor, id);
  if (!environment || !can(actor, 'download', environment.project_id)) return null;
  const [row] = revision === undefined
    ? await db.query<{ document: string; revision: number }>(
      'select document, revision from environment_revisions where environment_id = $1 order by revision desc limit 1', [id])
    : await db.query<{ document: string; revision: number }>(
      'select document, revision from environment_revisions where environment_id = $1 and revision = $2', [id, revision]);
  if (!row) return null;
  await log(db, actor, 'environment_downloaded', environment.project_id, id, { revision: row.revision });
  return { name: environment.name, ...row };
}

// MVP-17: updates are full versions, reviewed before publishing.

export async function startEnvironmentUpdate(db: Db, actor: Actor,
  input: { environmentId: string; text: string; note: unknown }): Promise<string> {
  const environment = await environmentFor(db, actor, input.environmentId);
  if (!environment) throw new UserError('Environment not found.');
  requireAccess(actor, 'upload', environment.project_id, actor.grants);
  const note = readNote(input.note);
  const { document, cleared } = readFile(input.text);
  await db.query('delete from pending_environment_uploads where expires_at <= now()');
  const [{ id }] = await db.query<{ id: string }>(
    `insert into pending_environment_uploads(environment_id, document, change_note, cleared_secrets, created_by, expires_at)
     values ($1, $2, $3, $4::text::jsonb, $5, now() + make_interval(hours => $6)) returning id`,
    [environment.id, JSON.stringify(document), note, JSON.stringify(cleared), actor.id, PENDING_HOURS]);
  return id;
}

interface PendingEnvironment { id: string; environment_id: string; document: string; change_note: string; cleared_secrets: string[]; created_by: string }

async function pendingFor(db: Db, actor: Actor, uploadId: string) {
  const [pending] = await db.query<PendingEnvironment>(
    `select id, environment_id, document, change_note, cleared_secrets, created_by
     from pending_environment_uploads where id = $1 and expires_at > now()`, [uploadId]);
  if (!pending || pending.created_by !== actor.id) return null;
  const environment = await environmentFor(db, actor, pending.environment_id);
  if (!environment || !can(actor, 'upload', environment.project_id)) return null;
  return { pending, environment };
}

async function latestDocument(db: Db, environmentId: string) {
  const [latest] = await db.query<{ revision: number; document: string }>(
    'select revision, document from environment_revisions where environment_id = $1 order by revision desc limit 1', [environmentId]);
  return { revision: latest.revision, document: JSON.parse(latest.document) as EnvironmentDocument };
}

export interface EnvironmentReview {
  uploadId: string;
  environment: { id: string; name: string; project_id: string };
  baseRevision: number;
  note: string;
  cleared: string[];
  diff: EnvironmentDiff;
}

export async function reviewEnvironmentUpdate(db: Db, actor: Actor, uploadId: string): Promise<EnvironmentReview | null> {
  const found = await pendingFor(db, actor, uploadId);
  if (!found) return null;
  const latest = await latestDocument(db, found.environment.id);
  return {
    uploadId, environment: found.environment, baseRevision: latest.revision, note: found.pending.change_note,
    cleared: found.pending.cleared_secrets, diff: diffEnvironments(latest.document, JSON.parse(found.pending.document)),
  };
}

export async function publishEnvironmentUpdate(db: Db, actor: Actor, uploadId: string, baseRevision: number) {
  return db.transaction(async tx => {
    const found = await pendingFor(tx, actor, uploadId);
    if (!found) throw new UserError('This upload is no longer available. Upload the file again.');
    requireAccess(actor, 'publish', found.environment.project_id, actor.grants);
    await tx.query('select id from environments where id = $1 for update', [found.environment.id]);
    const latest = await latestDocument(tx, found.environment.id);
    if (latest.revision !== baseRevision) throw new StaleUpdateError(latest.revision);
    const diff = diffEnvironments(latest.document, JSON.parse(found.pending.document));
    const revision = latest.revision + 1;
    await tx.query(
      `insert into environment_revisions(environment_id, revision, document, change_note, published_by, publisher_name, cleared_secrets)
       values ($1, $2, $3, $4, $5, $6, $7::text::jsonb)`,
      [found.environment.id, revision, found.pending.document, found.pending.change_note, actor.id, actor.display_name,
        JSON.stringify(found.pending.cleared_secrets)]);
    await tx.query('delete from pending_environment_uploads where id = $1', [uploadId]);
    await log(tx, actor, 'environment_published', found.environment.project_id, found.environment.id,
      { revision, added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length });
    return { environmentId: found.environment.id, revision };
  });
}

export async function discardEnvironmentUpdate(db: Db, actor: Actor, uploadId: string): Promise<string | null> {
  const found = await pendingFor(db, actor, uploadId);
  if (!found) return null;
  await db.query('delete from pending_environment_uploads where id = $1', [uploadId]);
  return found.environment.id;
}
