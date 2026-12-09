import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { canAccess } from '@/domain/access';
import { ActionForm } from '@/components/action-form';
import { CollectionFileInput } from '@/components/collection-file-input';
import { setProjectAccess } from '@/app/actions/projects';
import { publishCollection } from '@/app/actions/collections';
import { getProject, listCollections, projectAccess } from '@/server/workspace';
import { listEnvironments } from '@/server/environments';
import { EnvironmentFileInput } from '@/components/environment-file-input';
import { publishEnvironment } from '@/app/actions/environments';

export default async function Project({ params }: { params: Promise<{ id: string }> }) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { notFound(); }
  const project = await getProject(db, actor, id);
  if (!project) notFound();
  const [collections, environments] = await Promise.all([listCollections(db, actor, id), listEnvironments(db, actor, id)]);
  const canPublish = canAccess(actor, 'publish', id, actor.grants);
  const access = canAccess(actor, 'manageMembers') ? await projectAccess(db, actor, id) : [];
  return <><Link className="back-link" href="/projects">← All projects</Link>
    <header className="page-header"><p className="eyebrow">PROJECT</p><h1>{project.name}</h1>
      <p className="muted">{project.description || 'No description yet.'}</p>
      <Link className="start-link" href={`/projects/${id}/start`}>New to this project? Start here →</Link></header>
    <div className="content-split"><section aria-labelledby="collections-title">
      <div className="section-heading"><h2 id="collections-title">Collections</h2><span className="badge">{collections.length}</span></div>
      {collections.length ? <ul className="project-list">{collections.map(collection => <li key={collection.id}>
        <Link href={`/collections/${collection.id}`}><div><strong>{collection.name}</strong>
          <p>Revision {collection.latest_revision}</p></div><span aria-hidden="true">→</span></Link>
      </li>)}</ul> : <div className="empty"><span className="empty-mark">[ / ]</span><h3>No collections yet</h3>
        <p>{canPublish ? 'Upload the first collection to share these APIs with your team.' : 'Collections your team publishes will appear here.'}</p></div>}
    </section>
    {canPublish && <section className="panel"><h2>New collection</h2>
      <p className="muted">The first upload is published as revision 1. Secret values such as tokens and passwords are removed before saving.</p>
      <ActionForm action={publishCollection} label="Publish collection">
        <input type="hidden" name="projectId" value={id} />
        <label>Collection name<input name="name" required maxLength={120} /></label>
        <CollectionFileInput />
        <label>Change note<textarea name="note" maxLength={2000} rows={3} placeholder="For example: First version of the payment API" /></label>
      </ActionForm>
    </section>}</div>
    <div className="content-split access-section"><section aria-labelledby="environments-title">
      <div className="section-heading"><h2 id="environments-title">Environments</h2><span className="badge">{environments.length}</span></div>
      {environments.length ? <ul className="project-list">{environments.map(environment => <li key={environment.id}>
        <Link href={`/environments/${environment.id}`}><div><strong>{environment.name}</strong>
          <p>Revision {environment.latest_revision} · {environment.variables} variables</p></div><span aria-hidden="true">→</span></Link>
      </li>)}</ul> : <div className="empty"><span className="empty-mark">{'{ }'}</span><h3>No environments yet</h3>
        <p>{canPublish ? 'Share base URLs and variable names, such as Development or Staging, so everyone starts from the same setup.' : 'Environments your team publishes will appear here.'}</p></div>}
    </section>
    {canPublish && <section className="panel"><h2>New environment</h2>
      <p className="muted">Published as revision 1. Values of secret variables, such as tokens, are removed before saving.</p>
      <ActionForm action={publishEnvironment} label="Publish environment">
        <input type="hidden" name="projectId" value={id} />
        <label>Environment name<input name="name" maxLength={120} placeholder="Leave empty to use the name in the file" /></label>
        <EnvironmentFileInput />
        <label>Change note<textarea name="note" maxLength={2000} rows={2} /></label>
      </ActionForm>
    </section>}</div>
    {access.length > 0 && <section className="access-section"><div className="section-heading"><h2>Project access</h2><span className="badge">ADMIN</span></div>
      <p className="muted">Only members with access can open this project.</p>
      <ul className="member-list">{access.map(person => <li key={person.id}>
        <div><strong>{person.display_name}</strong><small>{person.role} · {person.active ? 'Active' : 'Inactive'} · {person.has_access ? 'Has access' : 'No access'}</small></div>
        {person.id === actor.id ? <span className="caption">You</span> :
          <ActionForm action={setProjectAccess} label={person.has_access ? 'Remove access' : 'Give access'} disabled={!person.active && !person.has_access}>
            <input type="hidden" name="projectId" value={id} /><input type="hidden" name="memberId" value={person.id} />
            <input type="hidden" name="enabled" value={String(!person.has_access)} />
          </ActionForm>}
      </li>)}</ul>
    </section>}</>;
}
