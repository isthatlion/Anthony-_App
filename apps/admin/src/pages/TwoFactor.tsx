import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth-context';
import { supabase } from '../lib/db';
import { Logo } from '../components/Logo';

interface Enrolment {
  factorId: string;
  qr: string;
  secret: string;
}

/**
 * Two-factor. Required for admins: the database grants admin access only to sessions that passed
 * this step. Optional for parish managers (`optional`), but once on, always asked for.
 * The first time, set up an authenticator app (scan the QR code); after that, enter the 6-digit
 * code it shows.
 */
export function TwoFactor({ optional, onCancel, onDone }: { optional?: boolean; onCancel?: () => void; onDone?: () => void }) {
  const { refresh, signOut, session, access } = useAuth();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Set up once per visit (React runs effects twice in development; two QR codes at once would clash).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const { data, error: e } = await supabase.auth.mfa.listFactors();
      if (e) return setError(e.message);
      const verified = data.totp.find((f) => f.status === 'verified');
      if (verified) return setFactorId(verified.id);
      // Start fresh: remove half-finished set-ups, then show a new QR code.
      for (const f of data.all.filter((x) => x.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: f.id });
      const en = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Anthony ${new Date().toISOString().slice(0, 10)}` });
      if (en.error) return setError(en.error.message);
      setEnrolment({ factorId: en.data.id, qr: en.data.totp.qr_code, secret: en.data.totp.secret });
      setFactorId(en.data.id);
    })();
  }, []);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const { error: e2 } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
    setBusy(false);
    if (e2) return setError('That code didn’t work. Codes change every 30 seconds; try the current one.');
    await refresh();
    onDone?.();
  };

  return (
    <form className={optional ? 'card' : 'card login'} onSubmit={verify}>
        {optional ? null : <div className="login-logo"><Logo layout="stacked" height={80} /></div>}
        <h1>Two-step sign-in</h1>
        {enrolment ? (
          <>
            <p>
              {access.role === 'admin' ? 'Admin accounts need a second step. ' : 'A second step keeps your parish safe if your password is ever guessed. '}
              Open an authenticator app on your phone (Google Authenticator,
              Microsoft Authenticator, 1Password…), add an account, and scan this code.
            </p>
            <img src={enrolment.qr} alt="QR code for your authenticator app" width={200} height={200} style={{ alignSelf: 'center' }} />
            <p className="small muted" style={{ overflowWrap: 'anywhere' }}>
              Can’t scan? Enter this key instead: <code>{enrolment.secret}</code>
            </p>
            <p>Then type the 6-digit code the app shows.</p>
          </>
        ) : (
          <p>Enter the 6-digit code from your authenticator app for {session?.user.email}.</p>
        )}
        <label className="field">
          Code
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            required
            style={{ fontSize: 24, letterSpacing: 4, maxWidth: 200 }}
          />
        </label>
        {error ? <div className="banner error" role="alert">{error}</div> : null}
        <div className="row">
          <button type="submit" disabled={busy || !factorId}>{busy ? 'Checking…' : 'Continue'}</button>
          {onCancel
            ? <button type="button" className="secondary" onClick={onCancel}>Not now</button>
            : <button type="button" className="secondary" onClick={() => void signOut()}>Sign out</button>}
        </div>
    </form>
  );
}
