import { requireActor } from '@/lib/session';
import { recentActivity } from '@/server/workspace';
import { formatDate } from '@/lib/format';

const LABELS: Record<string, string> = {
  sign_in: 'signed in',
  member_added: 'added member',
  member_deactivated: 'deactivated',
  member_activated: 'activated',
  project_created: 'created project',
  access_granted: 'gave access to',
  access_revoked: 'removed access from',
  collection_published: 'published',
  collection_downloaded: 'downloaded',
  environment_published: 'published environment',
  environment_downloaded: 'downloaded environment',
};

export default async function Activity() {
  const { db, actor } = await requireActor(true);
  const rows = await recentActivity(db, actor);
  return <><header className="page-header"><p className="eyebrow">WORKSPACE / ACTIVITY</p><h1>Activity</h1>
    <p className="muted">Who signed in, published, downloaded, or changed access, newest first. Shows the last 200 entries.</p></header>
    {rows.length === 0 ? <div className="empty"><p>No activity yet.</p></div> :
      <ul className="member-list">{rows.map((row, index) => <li key={index}><div>
        <strong>{row.actor_name ?? 'Someone'} {LABELS[row.action] ?? row.action} {row.target_name ?? ''}</strong>
        <small>{formatDate(row.at)}{row.project_name ? ` · ${row.project_name}` : ''}
          {typeof row.details.revision === 'number' ? ` · revision ${row.details.revision}` : ''}</small>
      </div></li>)}</ul>}</>;
}
