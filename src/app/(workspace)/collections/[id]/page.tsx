import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { parseCollection, requestSummaries } from '@/domain/collections';
import { getCollection } from '@/server/workspace';
import { formatDate } from '@/lib/format';
import { describeChange, type ChangeSummary } from '@/domain/change-summary';
import { canAccess } from '@/domain/access';
import { ActionForm } from '@/components/action-form';
import { CollectionFileInput } from '@/components/collection-file-input';
import { uploadUpdate } from '@/app/actions/updates';

export default async function Collection({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ published?: string }>;
}) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { notFound(); }
  const detail = await getCollection(db, actor, id);
  if (!detail) notFound();
  const { collection, latest, history } = detail;
  const requests = requestSummaries(parseCollection(latest.document));
  const cleared = latest.cleared_secrets;
  const canUpload = canAccess(actor, 'upload', collection.project_id, actor.grants);
  const { published } = await searchParams;
  return <><Link className="back-link" href={`/projects/${collection.project_id}`}>← Back to project</Link>
    <header className="page-header"><p className="eyebrow">POSTMAN COLLECTION</p><h1>{collection.name}</h1>
      <p className="muted">Revision {latest.revision} · {requests.length} requests · {formatDate(latest.published_at)} · {latest.publisher_name}</p>
    </header>
    {published && <p className="notice" role="status">Revision {latest.revision} is published.</p>}
    <div className="content-split"><div>
      <a className="download-link" href={`/collections/${id}/download`}>Download latest collection</a>
      <p className="caption">&ldquo;Latest&rdquo; means the most recently published revision.</p>
    </div>
    {canUpload && <section className="panel"><h2>Upload an update</h2>
      <p className="muted">You can upload only the requests that changed. Everything else is kept. You will see a preview before anything is published.</p>
      <ActionForm action={uploadUpdate} label="Preview changes">
        <input type="hidden" name="collectionId" value={id} />
        <CollectionFileInput />
        <label>Change note<textarea name="note" maxLength={2000} rows={3} placeholder="For example: Sprint 12, new refund fields" /></label>
      </ActionForm>
    </section>}</div>
    {cleared.length > 0 && <section className="notice" aria-labelledby="cleared-title">
      <strong id="cleared-title">{cleared.length} secret {cleared.length === 1 ? 'value was' : 'values were'} removed on upload.</strong>
      <p>Fill these in on your own computer after importing into Postman:</p>
      <ul>{cleared.map(place => <li key={place}><code>{place}</code></li>)}</ul>
    </section>}
    <section className="access-section" aria-labelledby="requests-title"><h2 id="requests-title">Requests</h2>
      {requests.length ? <ul className="request-list">{requests.map((request, index) => <li key={index}>
        <span className="badge method">{request.method}</span><div><strong>{request.name}</strong>
          {request.folder && <small>{request.folder}</small>}<code>{request.url || 'No URL yet'}</code></div>
      </li>)}</ul> : <div className="empty"><p>This collection has no requests yet.</p></div>}
    </section>
    <section className="access-section" aria-labelledby="history-title"><h2 id="history-title">Revision history</h2>
      <ul className="member-list">{history.map(revision => <li key={revision.revision}>
        <div><strong>Revision {revision.revision}{revision.revision === latest.revision ? ' · Latest' : ''}</strong>
          <small>{formatDate(revision.published_at)} · {revision.publisher_name}</small>
          <p className="change-line">{revision.summary ? describeChange(revision.summary)
            : revision.revision === 1 ? 'First published version.' : null}</p>
          {revision.summary && <ChangeDetails summary={revision.summary} />}
          <p className="revision-note">{revision.change_note || 'No change note.'}</p></div>
        <a href={`/collections/${id}/download?revision=${revision.revision}`}>Download revision {revision.revision}</a>
      </li>)}</ul>
    </section>
  </>;
}

function ChangeDetails({ summary }: { summary: ChangeSummary }) {
  const groups: [string, string[]][] = [
    ['Added', summary.added], ['Changed', summary.changed], ['Removed', summary.removed], ['Shared settings', summary.shared],
  ];
  if (!groups.some(([, items]) => items.length)) return null;
  return <details className="change-details"><summary>What changed</summary>
    {groups.filter(([, items]) => items.length).map(([title, items]) => <div key={title}>
      <h3>{title}</h3><ul>{items.map(item => <li key={item}><code>{item}</code></li>)}</ul>
    </div>)}
  </details>;
}
