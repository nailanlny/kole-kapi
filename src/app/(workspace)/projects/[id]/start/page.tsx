import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { getProject } from '@/server/workspace';
import { startHere } from '@/server/start-here';
import { formatDate } from '@/lib/format';

export const metadata = { title: 'Start here' };

export default async function StartHerePage({ params }: { params: Promise<{ id: string }> }) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { notFound(); }
  const project = await getProject(db, actor, id);
  if (!project) notFound();
  const { collections, environments, checklist } = await startHere(db, actor, id);
  const missing = checklist.needs.filter(need => need.missing);
  const fillIn = checklist.needs.filter(need => !need.missing);

  return <><Link className="back-link" href={`/projects/${id}`}>← Back to project</Link>
    <header className="page-header"><p className="eyebrow">START HERE</p><h1>{project.name}</h1>
      <p className="muted">Everything you need to call these APIs from Postman, in four steps.</p></header>

    <ol className="start-steps">
      <li><h2>Download the collections</h2>
        {collections.length ? <ul className="member-list">{collections.map(collection => <li key={collection.id}>
          <div><strong>{collection.name}</strong>
            <small>Revision {collection.revision} · {collection.requests} requests · {formatDate(collection.published_at)}</small></div>
          <a className="download-link" href={`/collections/${collection.id}/download`}>Download</a>
        </li>)}</ul> : <p className="muted">No collections are published yet. Ask an Editor of this project.</p>}
      </li>

      <li><h2>Download the environments</h2>
        {environments.length ? <ul className="member-list">{environments.map(environment => <li key={environment.id}>
          <div><strong>{environment.name}</strong>
            <small>Revision {environment.revision} · {environment.variables} variables · {formatDate(environment.published_at)}</small></div>
          <a className="download-link" href={`/environments/${environment.id}/download`}>Download</a>
        </li>)}</ul> : <p className="muted">No environments are published yet. You may need to set base URLs yourself; ask the team.</p>}
      </li>

      <li><h2>Import them into Postman</h2>
        <p>In Postman, choose <strong>Import</strong> and drop in the files you downloaded. Then pick the environment you need in the top-right corner.</p>
      </li>

      <li><h2>Fill in your own values</h2>
        {checklist.needs.length === 0
          ? <p>Nothing to fill in. {checklist.ready > 0 && `All ${checklist.ready} variables already have values.`}</p>
          : <>
            <p className="muted">These values are personal or secret, so they are never stored here. Fill them in on your own computer only.</p>
            {fillIn.length > 0 && <ul className="variable-list">{fillIn.map(need => <li key={need.name}>
              <code>{need.name}</code><span>Fill in under: {need.fillIn.join(', ')}</span>
              {need.usedBy.length > 0 && <small>Used by {need.usedBy.join(', ')}</small>}
            </li>)}</ul>}
            {missing.length > 0 && <div className="notice">
              <strong>Not defined anywhere yet. Ask the team for these values:</strong>
              <ul className="variable-list">{missing.map(need => <li key={need.name}>
                <code>{need.name}</code><small>Used by {need.usedBy.join(', ')}</small>
              </li>)}</ul>
            </div>}
            {checklist.ready > 0 && <p className="caption">{checklist.ready} other variables already have values.</p>}
          </>}
        {collections.some(collection => collection.cleared.length) && <details className="change-details">
          <summary>Secret values removed from the collections</summary>
          <ul>{collections.flatMap(collection => collection.cleared.map(place =>
            <li key={`${collection.id}:${place}`}><code>{collection.name}: {place}</code></li>))}</ul>
        </details>}
      </li>
    </ol>
  </>;
}
