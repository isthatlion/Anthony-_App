import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Captcha, captchaRequired, type CaptchaHandle } from '../components/Captcha';
import { Logo } from '../components/Logo';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/db';
import { siteUrl } from '../lib/site';

const MIN_PASSWORD = 10;

/**
 * "Forgot your password?" (/forgot). Sends a reset link by email. The reply is the same whether or
 * not the email has an account, so the page can't be used to find out who has one.
 */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const captcha = useRef<CaptchaHandle>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  if (sent) {
    return (
      <div className="card login">
        <div className="login-logo"><Logo layout="stacked" height={80} /></div>
        <h1>Check your email</h1>
        <p style={{ margin: 0 }}>
          If {email} has an Anthony account, we’ve sent it a link to choose a new password. The link works for one hour.
        </p>
        <p className="small muted" style={{ margin: 0 }}>Nothing there? Check your spam folder, or wait a minute and try again.</p>
        <Link to="/">Back to sign in</Link>
      </div>
    );
  }

  return (
    <form
      className="card login"
      onSubmit={async (e) => {
        e.preventDefault();
        if (captchaRequired && !token) return setError('Please complete the “I am human” check.');
        setBusy(true);
        setError(null);
        const { error: problem } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: siteUrl('reset'),
          captchaToken: token ?? undefined,
        });
        setBusy(false);
        captcha.current?.reset();
        if (!problem) return setSent(true);
        if (/captcha/i.test(problem.message)) return setError('Please complete the “I am human” check again.');
        if (problem.status === 429) return setError('Too many reset emails. Wait a few minutes, then try again.');
        setError(problem.message);
      }}
    >
      <h1 className="login-logo"><Logo layout="stacked" height={96} /></h1>
      <h2 style={{ margin: 0 }}>Forgot your password?</h2>
      <p className="muted" style={{ margin: 0 }}>Enter the email you sign in with. We’ll send you a link to choose a new password.</p>
      <label className="field">
        Email
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <Captcha ref={captcha} onToken={setToken} onError={setError} />
      {error ? <div className="banner error" role="alert">{error}</div> : null}
      <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send me a reset link'}</button>
      <Link to="/" className="small">Back to sign in</Link>
    </form>
  );
}

/**
 * Where the reset link lands (/reset). Supabase signs the person in from the link; they then choose
 * a new password. Two-factor is still asked for afterwards, so an email alone can't open the site.
 */
export function ResetPassword() {
  const { session, signOut, refresh } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Accounts with two-factor must enter a code first: Supabase only lets a fully signed-in
  // session change the password, and the reset link alone isn't enough.
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined);
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!session) return;
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(async ({ data }) => {
      if (!data || data.currentLevel === data.nextLevel) return setFactorId(null);
      const { data: factors } = await supabase.auth.mfa.listFactors();
      setFactorId(factors?.totp.find((f) => f.status === 'verified')?.id ?? null);
    });
  }, [session]);

  const cancel = (
    <button type="button" className="quiet" onClick={() => void signOut().then(() => navigate('/', { replace: true }))}>
      Cancel
    </button>
  );

  if (session && factorId === undefined) return <p className="muted">Loading…</p>;

  if (session && factorId) {
    return (
      <form
        className="card login"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const { error: problem } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
          setBusy(false);
          if (problem) return setError('That code didn’t work. Codes change every 30 seconds; try the current one.');
          await refresh();
          setFactorId(null);
        }}
      >
        <div className="login-logo"><Logo layout="stacked" height={80} /></div>
        <h1>Choose a new password</h1>
        <p style={{ margin: 0 }}>First, enter the 6-digit code from your authenticator app for {session.user.email}.</p>
        <label className="field">
          Code
          <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
        </label>
        {error ? <div className="banner error" role="alert">{error}</div> : null}
        <button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
        <p className="small muted" style={{ margin: 0 }}>Lost your authenticator app too? Contact the Anthony team for help.</p>
        {cancel}
      </form>
    );
  }

  if (!session) {
    return (
      <div className="card login">
        <div className="login-logo"><Logo layout="stacked" height={80} /></div>
        <h1>Reset link</h1>
        <div className="banner warn">This reset link has expired or was already used. Ask for a new one.</div>
        <Link to="/forgot">Send me a new link</Link>
      </div>
    );
  }

  return (
    <form
      className="card login"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (password.length < MIN_PASSWORD) return setError(`Choose a password of at least ${MIN_PASSWORD} characters.`);
        if (password !== confirm) return setError('The two passwords don’t match.');
        setBusy(true);
        const { error: problem } = await supabase.auth.updateUser({ password });
        setBusy(false);
        if (problem) {
          if (/different from the old/i.test(problem.message)) return setError('Choose a password different from your old one.');
          return setError(problem.message);
        }
        navigate('/', { replace: true });
      }}
    >
      <div className="login-logo"><Logo layout="stacked" height={80} /></div>
      <h1>Choose a new password</h1>
      <p className="small muted" style={{ margin: 0 }}>For {session.user.email}</p>
      <label className="field">
        New password
        <span className="hint">At least {MIN_PASSWORD} characters.</span>
        <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      <label className="field">
        Type it again
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </label>
      {error ? <div className="banner error" role="alert">{error}</div> : null}
      <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
      {cancel}
    </form>
  );
}
