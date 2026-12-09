import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { reviewEnvironmentUpdate } from '@/server/environments';
import { ActionForm } from '@/components/action-form';
import { publishReviewedEnvironment, discardEnvironment } from '@/app/actions/environments';

function Keys({ title, keys, note }: { title: string; keys: string[]; note?: string }) {
  if (!keys.length) return null;
  return <section className="access-section"><h2>{title}</h2>{note && <p className="muted">{note}</p>}
    <ul className="key-list">{keys.map(key => <li key={key}><code>{key}</code></li>)}</ul></section>;
}

export default async function ReviewEnvironment({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ stale?: string }>;
}) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { notFound(); }
  const review = await reviewEnvironmentUpdate(db, actor, id);
  if (!review) notFound();
  const { stale } = await searchParams;
  const { diff, environment } = review;
  return <><Link className="back-link" href={`/environments/${environment.id}`}>← Back to {environment.name}</Link>
    <header className="page-header"><p className="eyebrow">REVIEW NEW VERSION</p><h1>{environment.name}</h1>
      <p className="muted">Compared with revision {review.baseRevision}, the latest. This upload replaces the whole environment when you publish.</p></header>
    {stale && <p className="notice error" role="alert">Someone published revision {stale} while you were reviewing. This preview now compares with it. Check it again before publishing.</p>}

    <ul className="summary-row" aria-label="Summary">
      <li><strong>{diff.added.length}</strong> added</li>
      <li><strong>{diff.changed.length}</strong> changed</li>
      <li><strong>{diff.removed.length}</strong> removed</li>
      <li><strong>{diff.unchanged}</strong> unchanged</li>
    </ul>

    <ActionForm action={publishReviewedEnvironment} label={`Publish as revision ${review.baseRevision + 1}`}>
      <input type="hidden" name="uploadId" value={review.uploadId} />
      <input type="hidden" name="baseRevision" value={review.baseRevision} />
      <Keys title="Removed" keys={diff.removed} note="These variables are not in the new file, so they will not be in the new version. Earlier versions keep them." />
      <Keys title="Changed" keys={diff.changed} />
      <Keys title="Added" keys={diff.added} />
      {diff.renamed && <p className="notice">The name in the file changed from &ldquo;{diff.renamed.from}&rdquo; to &ldquo;{diff.renamed.to}&rdquo;. The environment keeps its name in Kole-Kapi.</p>}
      {review.cleared.length > 0 && <section className="notice"><strong>{review.cleared.length} secret {review.cleared.length === 1 ? 'value was' : 'values were'} removed from this upload.</strong>
        <ul>{review.cleared.map(key => <li key={key}><code>{key}</code></li>)}</ul></section>}
      <p className="caption">Change note: {review.note || 'none'}</p>
    </ActionForm>

    <form action={discardEnvironment} className="discard-form">
      <input type="hidden" name="uploadId" value={review.uploadId} />
      <button className="secondary" type="submit">Discard this upload</button>
    </form></>;
}
