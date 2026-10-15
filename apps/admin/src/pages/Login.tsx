import { useState } from 'react';
import { useAuth } from '../lib/auth-context';

export function Login({ notAdmin }: { notAdmin?: boolean }) {
  const { signIn, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (notAdmin) {
    return (
      <div className="card login">
        <h1>Not an admin</h1>
        <p>This account can’t edit parishes. Ask an existing admin to add you.</p>
        <button className="secondary" onClick={() => void signOut()}>Sign out</button>
      </div>
    );
  }

  return (
    <form
      className="card login"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(await signIn(email, password));
        setBusy(false);
      }}
    >
      <h1>Parish Finder Admin</h1>
      <p className="muted" style={{ margin: 0 }}>Sign in to add parishes and update times.</p>
      <label className="field">
        Email
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label className="field">
        Password
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      {error ? <div className="banner error" role="alert">{error}</div> : null}
      <button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}
