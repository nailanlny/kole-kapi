/**
 * Start-here page for new members: the latest collections and environments of one project,
 * and the variables each person must fill in. Read access is enough; downloads are logged where they happen.
 */
import { requireAccess } from '../domain/access.ts';
import { parseCollection, requestSummaries } from '../domain/collections.ts';
import { variableChecklist, type VariableChecklist } from '../domain/start-here.ts';
import type { EnvironmentDocument } from '../domain/environments.ts';
import type { Db } from './db.ts';
import type { Actor } from './workspace.ts';

export interface StartHere {
  collections: { id: string; name: string; revision: number; published_at: Date; requests: number; cleared: string[] }[];
  environments: { id: string; name: string; revision: number; published_at: Date; variables: number }[];
  checklist: VariableChecklist;
}

export async function startHere(db: Db, actor: Actor, projectId: string): Promise<StartHere> {
  requireAccess(actor, 'read', projectId, actor.grants);
  const collectionRows = await db.query<{ id: string; name: string; revision: number; published_at: Date; document: string; cleared_secrets: string[] }>(
    `select c.id, c.name, r.revision, r.published_at, r.document, r.cleared_secrets
     from collections c
     join lateral (select revision, published_at, document, cleared_secrets from collection_revisions
                   where collection_id = c.id order by revision desc limit 1) r on true
     where c.project_id = $1 order by c.name`, [projectId]);
  const environmentRows = await db.query<{ id: string; name: string; revision: number; published_at: Date; document: string }>(
    `select e.id, e.name, r.revision, r.published_at, r.document
     from environments e
     join lateral (select revision, published_at, document from environment_revisions
                   where environment_id = e.id order by revision desc limit 1) r on true
     where e.project_id = $1 order by e.name`, [projectId]);

  const collections = collectionRows.map(row => ({ ...row, parsed: parseCollection(row.document) }));
  const environments = environmentRows.map(row => ({ ...row, parsed: JSON.parse(row.document) as EnvironmentDocument }));
  return {
    collections: collections.map(row => ({
      id: row.id, name: row.name, revision: row.revision, published_at: row.published_at,
      requests: requestSummaries(row.parsed).length, cleared: row.cleared_secrets,
    })),
    environments: environments.map(row => ({
      id: row.id, name: row.name, revision: row.revision, published_at: row.published_at, variables: row.parsed.values.length,
    })),
    checklist: variableChecklist(
      collections.map(row => ({ name: row.name, document: row.parsed })),
      environments.map(row => ({ name: row.name, document: row.parsed }))),
  };
}
