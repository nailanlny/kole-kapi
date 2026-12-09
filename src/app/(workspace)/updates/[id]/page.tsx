import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { reviewUpdate } from '@/server/updates';
import type { RequestRef } from '@/domain/merge';
import { ActionForm } from '@/components/action-form';
import { publishReviewedUpdate, discardPendingUpdate } from '@/app/actions/updates';

function Request({ request }: { request: RequestRef }) {
  return <div><strong>{request.name}</strong>
    <small>{request.folder.length ? `${request.folder.join(' / ')} · ` : ''}<span className="method">{request.method}</span> {request.url || 'No URL'}</small></div>;
}

export default async function ReviewUpdate({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ stale?: string }>;
}) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { notFound(); }
  const review = await reviewUpdate(db, actor, id);
  if (!review) notFound();
  const { stale } = await searchParams;
  const { preview, collection } = review;
  const nothing = !preview.added.length && !preview.changed.length && !preview.uncertain.length && !preview.shared.length;

  return <><Link className="back-link" href={`/collections/${collection.id}`}>← Back to {collection.name}</Link>
    <header className="page-header"><p className="eyebrow">REVIEW UPDATE</p><h1>{collection.name}</h1>
      <p className="muted">Compared with revision {review.baseRevision}, the latest. Nothing changes until you publish.</p></header>

    {stale && <p className="notice error" role="alert">Someone published revision {stale} while you were reviewing. This preview now compares with it. Check it again before publishing.</p>}

    <ul className="summary-row" aria-label="Summary">
      <li><strong>{preview.added.length}</strong> new</li>
      <li><strong>{preview.changed.length}</strong> changed</li>
      <li><strong>{preview.unchanged.length}</strong> unchanged</li>
      <li><strong>{preview.uncertain.length}</strong> need your choice</li>
      <li><strong>{preview.missing.length}</strong> not in this upload</li>
    </ul>

    <ActionForm action={publishReviewedUpdate} label={`Publish as revision ${review.baseRevision + 1}`}>
      <input type="hidden" name="uploadId" value={review.uploadId} />
      <input type="hidden" name="baseRevision" value={review.baseRevision} />

      {preview.uncertain.length > 0 && <section className="access-section" aria-labelledby="choose-title">
        <h2 id="choose-title">Needs your choice</h2>
        <p className="muted">Kole-Kapi is not sure which request these replace, so it will not guess. Choose for each one.</p>
        <ul className="member-list">{preview.uncertain.map(entry => <li key={entry.incoming.key} className="choice">
          <Request request={entry.incoming} />
          <fieldset><legend className="caption">What should this upload do?</legend>
            {entry.candidates.map(candidate => <label key={candidate.key} className="radio">
              <input type="radio" name={`choice:${entry.incoming.key}`} value={candidate.key} required />
              Update &ldquo;{candidate.name}&rdquo;{candidate.folder.length ? ` in ${candidate.folder.join(' / ')}` : ''}</label>)}
            <label className="radio"><input type="radio" name={`choice:${entry.incoming.key}`} value="new" required /> Add as a new request</label>
          </fieldset>
        </li>)}</ul>
      </section>}

      {preview.changed.length > 0 && <section className="access-section"><h2>Changed</h2>
        <ul className="member-list">{preview.changed.map(entry => <li key={entry.incoming.key}>
          <Request request={entry.incoming} /><span className="badge">{entry.parts.join(', ')}</span></li>)}</ul></section>}

      {preview.added.length > 0 && <section className="access-section"><h2>New</h2>
        <ul className="member-list">{preview.added.map(entry => <li key={entry.key}><Request request={entry} /><span className="badge">new</span></li>)}</ul></section>}

      {preview.missing.length > 0 && <section className="access-section"><h2>Not in this upload</h2>
        <p className="muted">These stay in the latest version. Tick one only if it should be removed.</p>
        <ul className="member-list">{preview.missing.map(entry => <li key={entry.key}><Request request={entry} />
          <label className="checkbox"><input type="checkbox" name="remove" value={entry.key} /> Remove</label></li>)}</ul></section>}

      {preview.shared.length > 0 && <section className="access-section"><h2>Shared settings</h2>
        <p className="muted">These settings can affect requests that are not in this upload.</p>
        <ul>{preview.shared.map(change => <li key={change}>{change}</li>)}</ul></section>}

      {preview.unchanged.length > 0 && <details className="access-section"><summary>{preview.unchanged.length} unchanged</summary>
        <ul className="member-list">{preview.unchanged.map(entry => <li key={entry.incoming.key}><Request request={entry.incoming} /></li>)}</ul></details>}

      {review.cleared.length > 0 && <section className="notice"><strong>{review.cleared.length} secret {review.cleared.length === 1 ? 'value was' : 'values were'} removed from this upload.</strong>
        <ul>{review.cleared.map(place => <li key={place}><code>{place}</code></li>)}</ul></section>}

      <p className="caption">{nothing ? 'This upload does not change anything. You can still publish it as a new revision, or discard it.' : `Change note: ${review.note || 'none'}`}</p>
    </ActionForm>

    <form action={discardPendingUpdate} className="discard-form">
      <input type="hidden" name="uploadId" value={review.uploadId} />
      <button className="secondary" type="submit">Discard this upload</button>
    </form></>;
}
