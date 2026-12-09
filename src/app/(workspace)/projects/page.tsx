import Link from 'next/link';
import { requireActor } from '@/lib/session';
import { ActionForm } from '@/components/action-form';
import { createProject } from '@/app/actions/projects';
import { listProjects } from '@/server/workspace';

export default async function Projects() {
  const { db, actor } = await requireActor();
  const projects = await listProjects(db, actor);
  const admin = actor.role === 'Admin';
  return <><header className="page-header"><p className="eyebrow">WORKSPACE / PROJECTS</p><h1>Your projects</h1>
    <p className="muted">Every project shared with you, in one place.</p></header>
    <div className="content-split"><section aria-label="Projects">
      <div className="section-heading"><h2>Projects</h2><span className="badge">{projects.length}</span></div>
      {projects.length === 0 ? <div className="empty"><span className="empty-mark">[ / ]</span><h3>No projects yet</h3>
        <p>{admin ? 'Create the first project to organize your team’s APIs.' : 'An Admin will share projects with you.'}</p></div> :
        <ul className="project-list">{projects.map(project => <li key={project.id}><Link href={`/projects/${project.id}`}>
          <div><h3>{project.name}</h3><p>{project.description || 'No description yet.'}</p></div><span aria-hidden="true">↗</span>
        </Link></li>)}</ul>}
    </section>{admin && <section className="panel"><p className="eyebrow">START HERE</p><h2>New project</h2>
      <ActionForm action={createProject} label="Create project">
        <label>Project name<input name="name" maxLength={120} placeholder="For example: Payment Service" required /></label>
        <label>Description<textarea name="description" maxLength={2000} rows={4} placeholder="What is this project for?" /></label>
      </ActionForm></section>}</div></>;
}
