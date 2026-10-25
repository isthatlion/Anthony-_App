import { useEffect, useRef, useState } from 'react';
import { Captcha, captchaRequired, type CaptchaHandle } from '../components/Captcha';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/db';
import { Logo } from '../components/Logo';

interface InviteInfo {
  state: 'ok' | 'expired' | 'used' | 'revoked' | 'invalid';
  email?: string;
  full_name?: string | null;
  role?: 'admin' | 'parish_manager';
  expires_at?: string;
  parishes?: string[];
}

const ACCEPT_ERRORS: Record<string, string> = {
  invalid: 'This invite link isn’t valid. Check you copied the whole link.',
  expired: 'This invite link has expired. Ask the Anthony team to send a new one.',
  used: 'This invite has already been accepted. Sign in instead.',
  revoked: 'This invite link was replaced by a newer one. Use the latest link you were sent.',
  wrong_email: 'You’re signed in with a different email from the one this invite was sent to.',
  has_account: 'This sign-in already belongs to another Anthony account.',
};

const MIN_PASSWORD = 10;

/**
 * Where an invite link lands (/invite/<token>). The person creates a password (or signs in, if
 * they already have one) with the invited email, and the account becomes active.
 */
export function Invite({ token }: { token: string }) {
  const { session, refresh, signOut } = useAuth();
  const navigate = useNavigate();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captcha = useRef<CaptchaHandle>(null);

  useEffect(() => {
    void supabase.rpc('invite_info', { p_token: token }).then(({ data, error: e }) =>
      setInfo(e ? { state: 'invalid' } : (data as InviteInfo)));
  }, [token]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.rpc('accept_invite', { p_token: token });
    setBusy(false);
    if (e) return setError(e.message);
    if (data !== 'ok') return setError(ACCEPT_ERRORS[data as string] ?? 'Something went wrong. Try the link again.');
    await refresh();
    navigate('/', { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!info?.email) return;
    setError(null);
    if (mode === 'create') {
      if (password.length < MIN_PASSWORD) return setError(`Choose a password of at least ${MIN_PASSWORD} characters.`);
      if (password !== confirm) return setError('The two passwords don’t match.');
    }
    if (captchaRequired && !captchaToken) return setError('Please complete the “I am human” check.');
    setBusy(true);
    const options = { captchaToken: captchaToken ?? undefined };
    const result =
      mode === 'create'
        ? await supabase.auth.signUp({ email: info.email, password, options: { ...options, emailRedirectTo: window.location.href } })
        : await supabase.auth.signInWithPassword({ email: info.email, password, options });
    setBusy(false);
    captcha.current?.reset();
    if (result.error) {
      if (/captcha/i.test(result.error.message)) return setError('Please complete the “I am human” check again.');
      if (/already registered|already exists/i.test(result.error.message)) {
        setMode('signin');
        return setError('You already have a password for this email. Sign in with it below.');
      }
      return setError(mode === 'signin' ? 'That password didn’t match.' : result.error.message);
    }
    // When email confirmation is on, sign-up waits until they click the link in their email.
    if (!result.data.session) setNotice(`We sent a confirmation email to ${info.email}. Open it, then come back to this page.`);
    else await accept();
  };

  if (!info) return <main><p className="muted">Loading…</p></main>;

  if (info.state !== 'ok') {
    return (
      <div className="card login">
        <div className="login-logo"><Logo layout="stacked" height={80} /></div>
        <h1>Invite link</h1>
        <div className="banner warn">{ACCEPT_ERRORS[info.state]}</div>
        {info.state === 'used' && <button onClick={() => navigate('/', { replace: true })}>Sign in</button>}
      </div>
    );
  }

  const intro = (
    <>
      <div className="login-logo"><Logo layout="stacked" height={80} /></div>
      <h1>Welcome to Anthony</h1>
      <p style={{ margin: 0 }}>
        {info.full_name ? `${info.full_name}, you’ve` : 'You’ve'} been invited to{' '}
        {info.role === 'admin' ? 'help run Anthony as an admin.' : 'keep these parishes’ times up to date:'}
      </p>
      {info.parishes?.length ? <ul style={{ margin: 0 }}>{info.parishes.map((p) => <li key={p}>{p}</li>)}</ul> : null}
      <p className="small muted" style={{ margin: 0 }}>This link works until {new Date(info.expires_at!).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}.</p>
    </>
  );

  if (session) {
    const sameEmail = session.user.email?.toLowerCase() === info.email?.toLowerCase();
    return (
      <div className="card login">
        {intro}
        {sameEmail ? (
          <button onClick={() => void accept()} disabled={busy}>{busy ? 'One moment…' : 'Accept and continue'}</button>
        ) : (
          <>
            <div className="banner warn">
              You’re signed in as {session.user.email}, but this invite is for {info.email}. Sign out, then open the link again.
            </div>
            <button className="secondary" onClick={() => void signOut()}>Sign out</button>
          </>
        )}
        {error && <div className="banner error" role="alert">{error}</div>}
      </div>
    );
  }

  return (
    <form className="card login" onSubmit={submit}>
      {intro}
      <label className="field">
        Email
        <input type="email" value={info.email} readOnly autoComplete="username" />
      </label>
      <label className="field">
        {mode === 'create' ? 'Choose a password' : 'Password'}
        {mode === 'create' && <span className="hint">At least {MIN_PASSWORD} characters. Only you will know it.</span>}
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'create' ? 'new-password' : 'current-password'} required />
      </label>
      {mode === 'create' && (
        <label className="field">
          Type it again
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </label>
      )}
      <Captcha ref={captcha} onToken={setCaptchaToken} onError={setError} />
      {error && <div className="banner error" role="alert">{error}</div>}
      {notice && <div className="banner ok" role="status">{notice}</div>}
      <button type="submit" disabled={busy}>{busy ? 'One moment…' : mode === 'create' ? 'Create my account' : 'Sign in'}</button>
      <button type="button" className="quiet" onClick={() => { setMode(mode === 'create' ? 'signin' : 'create'); setError(null); }}>
        {mode === 'create' ? 'I already have a password for this email' : 'I need to create a password'}
      </button>
    </form>
  );
}
