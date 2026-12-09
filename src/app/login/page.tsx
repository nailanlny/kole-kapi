import { ActionForm } from '@/components/action-form';
import { login } from '../actions/auth';

export default function Login() {
  return <main id="main" className="login-layout">
    <section className="login-story"><span className="brand">k<span>·</span>k / Kole-Kapi</span>
      <div><p className="eyebrow">ONE PLACE FOR YOUR TEAM</p><h1>Team APIs.<br />One place.</h1>
        <p>The latest Postman collections for your team, with their full history, on your own network.</p></div>
      <p className="caption">KOLE-KAPI · FROM &ldquo;KOLEK API&rdquo;, COLLECT API</p>
    </section>
    <section className="login-panel"><div className="login-form">
      <p className="eyebrow">WELCOME BACK</p><h2>Sign in</h2>
      <p className="muted">Use the account your Admin gave you.</p>
      <ActionForm action={login} label="Sign in →">
        <label>Email<input type="email" name="email" autoComplete="username" maxLength={254} required /></label>
        <label>Password<input type="password" name="password" autoComplete="current-password" maxLength={128} required /></label>
      </ActionForm>
      <p className="caption">Need access? Ask an Admin on your team.</p>
    </div></section>
  </main>;
}
