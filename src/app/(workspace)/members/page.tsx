import { requireActor } from '@/lib/session';
import { ActionForm } from '@/components/action-form';
import { addMember, setMemberActive } from '@/app/actions/members';
import { listMembers } from '@/server/workspace';

export default async function Members() {
  const { db, actor } = await requireActor(true);
  const members = await listMembers(db, actor);
  return <><header className="page-header"><p className="eyebrow">WORKSPACE / MEMBERS</p><h1>The people behind the APIs</h1>
    <p className="muted">Add members and manage who can sign in.</p></header>
    <div className="content-split"><section><div className="section-heading"><h2>Team members</h2><span className="badge">{members.length}</span></div>
      <ul className="member-list">{members.map(person => <li key={person.id}>
        <div><strong>{person.display_name}</strong><small>{person.email}</small>
          <span className="badge">{person.role} · {person.active ? 'Active' : 'Inactive'}</span></div>
        {person.id === actor.id ? <span className="caption">You</span> :
          <ActionForm action={setMemberActive} label={person.active ? 'Deactivate' : 'Activate'}>
            <input type="hidden" name="memberId" value={person.id} /><input type="hidden" name="active" value={String(!person.active)} />
          </ActionForm>}
      </li>)}</ul>
      <p className="caption">Deactivating a member signs them out right away. Everything they published stays.</p>
    </section><section className="panel"><p className="eyebrow">INVITE YOUR TEAM</p><h2>Add member</h2>
      <ActionForm action={addMember} label="Add member">
        <label>Name<input name="name" autoComplete="off" maxLength={120} required /></label>
        <label>Email<input name="email" type="email" autoComplete="off" maxLength={254} required /></label>
        <label>Role<select name="role" defaultValue="Viewer"><option>Viewer</option><option>Editor</option><option>Admin</option></select></label>
        <p className="caption">Viewers read and download. Editors also upload and publish. Admins also manage members and projects.</p>
        <label>Initial password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
        <p className="caption">At least 12 characters. Share it with the member privately.</p>
      </ActionForm>
    </section></div></>;
}
