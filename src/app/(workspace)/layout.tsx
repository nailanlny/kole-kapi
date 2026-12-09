import Link from 'next/link';
import { requireActor } from '@/lib/session';
import { logout } from '../actions/auth';

export default async function Workspace({ children }: { children: React.ReactNode }) {
  const { actor } = await requireActor();
  const admin = actor.role === 'Admin';
  return <div className="workspace">
    <aside className="sidebar"><Link className="brand" href="/projects">k<span>·</span>k / Kole-Kapi</Link>
      <p className="eyebrow">WORKSPACE</p>
      <nav aria-label="Main"><Link href="/projects">Projects <span>↗</span></Link>
        {admin && <Link href="/members">Members <span>↗</span></Link>}
        {admin && <Link href="/activity">Activity <span>↗</span></Link>}</nav>
      <div className="account"><p>{actor.display_name}<small>{actor.role}</small></p>
        <form action={logout}><button className="secondary" type="submit">Sign out</button></form></div>
    </aside><main id="main" className="main-content">{children}</main>
  </div>;
}
