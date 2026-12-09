/**
 * Stage 2 on the server (MVP-09 to MVP-15): upload an update, preview it, and publish it as one revision.
 */
import { canAccess, requireAccess } from '../domain/access.ts';
import { parseCollection, type CollectionDocument } from '../domain/collections.ts';
import { clearSecrets } from '../domain/secrets.ts';
import { readCollectionUpload } from '../domain/openapi.ts';
import { previewUpdate, applyUpdate, MergeError, type Decisions, type UpdatePreview } from '../domain/merge.ts';
import { UserError, type Db } from './db.ts';
import { MAX_NOTE, type Actor } from './workspace.ts';

export const PENDING_HOURS = 24;

async function collectionFor(db: Db, actor: Actor, collectionId: string) {
  const [collection] = await db.query<{ id: string; name: string; project_id: string }>(
    'select id, name, project_id from collections where id = $1', [collectionId]);
  if (!collection || !canAccess(actor, 'read', collection.project_id, actor.grants)) return null;
  return collection;
}

async function latestRevision(db: Db, collectionId: string) {
  const [latest] = await db.query<{ revision: number; document: string; cleared_secrets: string[] }>(
    `select revision, document, cleared_secrets from collection_revisions
     where collection_id = $1 order by revision desc limit 1`, [collectionId]);
  return latest;
}

/** MVP-09: stores the upload for review. The latest revision does not change. */
export async function startUpdate(db: Db, actor: Actor,
  input: { collectionId: string; text: string; note: unknown }): Promise<string> {
  const collection = await collectionFor(db, actor, input.collectionId);
  if (!collection) throw new UserError('Collection not found.');
  requireAccess(actor, 'upload', collection.project_id, actor.grants);
  const note = typeof input.note === 'string' ? input.note.trim() : '';
  if (note.length > MAX_NOTE) throw new UserError(`The change note can be at most ${MAX_NOTE} characters.`);
  let parsed: CollectionDocument;
  try { parsed = readCollectionUpload(input.text).document; } catch (error) { throw new UserError((error as Error).message); }
  const { document, cleared } = clearSecrets(parsed);
  await db.query('delete from pending_uploads where expires_at <= now()');
  const [{ id }] = await db.query<{ id: string }>(
    `insert into pending_uploads(collection_id, document, change_note, cleared_secrets, created_by, expires_at)
     values ($1, $2, $3, $4::text::jsonb, $5, now() + make_interval(hours => $6)) returning id`,
    [collection.id, JSON.stringify(document), note, JSON.stringify(cleared), actor.id, PENDING_HOURS]);
  return id;
}

interface Pending {
  id: string; collection_id: string; document: string; change_note: string; cleared_secrets: string[]; created_by: string;
}

/** Only the member who uploaded can see or publish their pending update, and only while they may still upload. */
async function pendingFor(db: Db, actor: Actor, uploadId: string) {
  const [pending] = await db.query<Pending>(
    `select id, collection_id, document, change_note, cleared_secrets, created_by
     from pending_uploads where id = $1 and expires_at > now()`, [uploadId]);
  if (!pending || pending.created_by !== actor.id) return null;
  const collection = await collectionFor(db, actor, pending.collection_id);
  if (!collection || !canAccess(actor, 'upload', collection.project_id, actor.grants)) return null;
  return { pending, collection };
}

export interface UpdateReview {
  uploadId: string;
  collection: { id: string; name: string; project_id: string };
  baseRevision: number;
  note: string;
  cleared: string[];
  preview: UpdatePreview;
}

/** MVP-10 and MVP-11: compares the upload with the latest revision as it is right now. */
export async function reviewUpdate(db: Db, actor: Actor, uploadId: string): Promise<UpdateReview | null> {
  const found = await pendingFor(db, actor, uploadId);
  if (!found) return null;
  const latest = await latestRevision(db, found.collection.id);
  const preview = previewUpdate(parseCollection(latest.document), parseCollection(found.pending.document));
  return {
    uploadId, collection: found.collection, baseRevision: latest.revision,
    note: found.pending.change_note, cleared: found.pending.cleared_secrets, preview,
  };
}

export class StaleUpdateError extends UserError {
  readonly latest: number;
  constructor(latest: number) {
    super(`Someone published revision ${latest} after this preview was made. Review the updated preview before publishing.`);
    this.name = 'StaleUpdateError';
    this.latest = latest;
  }
}

/**
 * MVP-12 to MVP-15: merges and publishes one new revision in a single transaction.
 * If the latest revision changed since the preview, nothing is published.
 */
export async function publishUpdate(db: Db, actor: Actor, uploadId: string, baseRevision: number, decisions: Decisions) {
  return db.transaction(async tx => {
    const found = await pendingFor(tx, actor, uploadId);
    if (!found) throw new UserError('This upload is no longer available. Upload the file again.');
    requireAccess(actor, 'publish', found.collection.project_id, actor.grants);
    // Lock the collection so two publishes cannot both build on the same revision.
    await tx.query('select id from collections where id = $1 for update', [found.collection.id]);
    const latest = await latestRevision(tx, found.collection.id);
    if (latest.revision !== baseRevision) throw new StaleUpdateError(latest.revision);

    let merged;
    try {
      merged = applyUpdate(parseCollection(latest.document), parseCollection(found.pending.document), decisions);
    } catch (error) {
      if (error instanceof MergeError) throw new UserError(error.message);
      throw error;
    }
    const { document, cleared: clearedNow } = clearSecrets(merged.document);
    parseCollection(JSON.stringify(document));
    const cleared = [...new Set([...found.pending.cleared_secrets, ...clearedNow])];
    const revision = latest.revision + 1;
    await tx.query(
      `insert into collection_revisions(collection_id, revision, document, change_note, published_by, publisher_name, cleared_secrets)
       values ($1, $2, $3, $4, $5, $6, $7::text::jsonb)`,
      [found.collection.id, revision, JSON.stringify(document), found.pending.change_note, actor.id, actor.display_name, JSON.stringify(cleared)]);
    await tx.query('delete from pending_uploads where id = $1', [uploadId]);
    await tx.query(
      `insert into activity_log(actor_id, action, project_id, target_id, details) values ($1, 'collection_published', $2, $3, $4::text::jsonb)`,
      [actor.id, found.collection.project_id, found.collection.id, JSON.stringify({ revision, ...merged.summary })]);
    return { collectionId: found.collection.id, revision, summary: merged.summary };
  });
}

export async function discardUpdate(db: Db, actor: Actor, uploadId: string): Promise<string | null> {
  const found = await pendingFor(db, actor, uploadId);
  if (!found) return null;
  await db.query('delete from pending_uploads where id = $1', [uploadId]);
  return found.collection.id;
}
