import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { canAccess } from '@/domain/access';
import { getEnvironment } from '@/server/environments';
import { formatDate } from '@/lib/format';
import { ActionForm } from '@/components/action-form';
import { EnvironmentFileInput } from '@/components/environment-file-input';
import { uploadEnvironmentUpdate } from '@/app/actions/environments';

export default async function Environment({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ published?: string }>;
}) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { notFound(); }
  const detail = await getEnvironment(db, actor, id);
  if (!detail) notFound();
  const { environment, latest, history } = detail;
  const cleared = new Set(latest.cleared_secrets);
  const canUpload = canAccess(actor, 'upload', environment.project_id, actor.grants);
  const { published } = await searchParams;
  return <><Link className="back-link" href={`/projects/${environment.project_id}`}>← Back to project</Link>
    <header className="page-header"><p className="eyebrow">POSTMAN ENVIRONMENT</p><h1>{environment.name}</h1>
      <p className="muted">Revision {latest.revision} · {latest.document.values.length} variables · {formatDate(latest.published_at)} · {latest.publisher_name}</p>
    </header>
    {published && <p className="notice" role="status">Revision {latest.revision} is published.</p>}
    <div className="content-split"><div>
      <a className="download-link" href={`/environments/${id}/download`}>Download latest environment</a>
      <p className="caption">This is a template. After importing it into Postman, fill in the values marked &ldquo;fill in yourself&rdquo;.</p>
    </div>
    {canUpload && <section className="panel"><h2>Upload a new version</h2>
      <p className="muted">Upload the whole environment. You will see which variables were added, changed or removed before anything is published.</p>
      <ActionForm action={uploadEnvironmentUpdate} label="Preview changes">
        <input type="hidden" name="environmentId" value={id} />
        <EnvironmentFileInput />
        <label>Change note<textarea name="note" maxLength={2000} rows={3} placeholder="For example: New staging host" /></label>
      </ActionForm>
    </section>}</div>

    <section className="access-section" aria-labelledby="variables-title"><h2 id="variables-title">Variables</h2>
      {latest.document.values.length ? <table className="variables">
        <thead><tr><th scope="col">Name</th><th scope="col">Value</th><th scope="col">Type</th></tr></thead>
        <tbody>{latest.document.values.map(variable => <tr key={variable.key} className={variable.enabled === false ? 'disabled' : undefined}>
          <th scope="row"><code>{variable.key}</code>{variable.enabled === false && <small>disabled</small>}</th>
          <td>{cleared.has(variable.key) || (variable.type === 'secret' && variable.value === '')
            ? <span className="badge">fill in yourself</span> : <code>{String(variable.value ?? '')}</code>}</td>
          <td>{variable.type ?? 'default'}</td>
        </tr>)}</tbody>
      </table> : <div className="empty"><p>This environment has no variables yet.</p></div>}
    </section>

    <section className="access-section" aria-labelledby="history-title"><h2 id="history-title">Revision history</h2>
      <ul className="member-list">{history.map(revision => <li key={revision.revision}>
        <div><strong>Revision {revision.revision}{revision.revision === latest.revision ? ' · Latest' : ''}</strong>
          <small>{formatDate(revision.published_at)} · {revision.publisher_name}</small>
          <p className="revision-note">{revision.change_note || 'No change note.'}</p></div>
        <a href={`/environments/${id}/download?revision=${revision.revision}`}>Download revision {revision.revision}</a>
      </li>)}</ul>
    </section></>;
}
