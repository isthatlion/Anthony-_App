import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Captcha, captchaRequired, type CaptchaHandle } from '../components/Captcha';
import { useAuth } from '../lib/auth-context';
import { Logo } from '../components/Logo';

export function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const captcha = useRef<CaptchaHandle>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="card login"
      onSubmit={async (e) => {
        e.preventDefault();
        if (captchaRequired && !token) return setError('Please complete the “I am human” check.');
        setBusy(true);
        const problem = await signIn(email, password, token);
        setBusy(false);
        setError(problem);
        if (problem) captcha.current?.reset();
      }}
    >
      <h1 className="login-logo"><Logo layout="stacked" height={96} /></h1>
      <p className="muted" style={{ margin: 0 }}>Sign in to update your parish’s times, manage your Catholic group, or run Anthony.</p>
      <label className="field">
        Email
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label className="field">
        Password
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      <Captcha ref={captcha} onToken={setToken} onError={setError} />
      {error ? <div className="banner error" role="alert">{error}</div> : null}
      <button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <Link to="/forgot" className="small">Forgot your password?</Link>
      <div className="stack" style={{ gap: 4 }}>
        <span className="small" style={{ fontWeight: 600 }}>New to Anthony?</span>
        <p className="small" style={{ margin: 0 }}>
          Work at a parish? <Link to="/signup">Ask for access to keep its times up to date</Link>.
        </p>
        <p className="small" style={{ margin: 0 }}>
          Run a Catholic group, at a parish or on its own? <Link to="/signup?as=organizer">Sign up to list your group and its events</Link>.
        </p>
      </div>
    </form>
  );
}
