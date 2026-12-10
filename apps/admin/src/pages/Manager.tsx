import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth, type Access } from '../lib/auth-context';
import { TEAM_EMAIL } from '../lib/contact';
import { supabase } from '../lib/db';
import { RequestCard, RequestParishesForm, useMyRequests } from './MyRequests';
import { TwoFactor } from './TwoFactor';
import { ConfirmButton } from '../components/ConfirmButton';
import { siteUrl } from '../lib/site';

/** A parish manager's home: straight to the parish if there's only one, otherwise a list. */
export function MyParishes() {
  const { access } = useAuth();
  const parishes = access.parishes ?? [];
  if (parishes.length === 1) return <Navigate to={`/parish/${parishes[0]!.id}`} replace />;
  return (
    <>
      <h1>Your parishes</h1>
      {parishes.length === 0 ? (
        <div className="card"><p style={{ margin: 0 }}>You don’t have any parishes yet. The Anthony team will add them to your account.</p></div>
      ) : (
        <section className="card">
          {parishes.map((p) => (
            <Link key={p.id} to={`/parish/${p.id}`} className="service" style={{ textDecoration: 'none' }}>
              <span style={{ flex: 1 }}><strong>{p.name}</strong><br /><span className="small muted">{p.city}</span></span>
              <span aria-hidden>›</span>
            </Link>
          ))}
        </section>
      )}
      <p style={{ margin: 0 }}><Link to="/request">Request access to another parish</Link></p>
    </>
  );
}

/** Your account: two-step sign-in (optional for managers) and your password. */
export function MyAccount() {
  const { access, session, refresh, isOrganizer } = useAuth();
  const [settingUp, setSettingUp] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const turnOff = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) await supabase.auth.mfa.unenroll({ factorId: f.id });
    // Signing in again gives a session without the second step.
    await supabase.auth.refreshSession();
    await refresh();
    setMessage('Two-step sign-in is off.');
  };

  return (
    <>
      <h1>Your account</h1>
      <section className="card">
        <div><strong>{access.full_name || session?.user.email}</strong><br /><span className="muted">{session?.user.email}</span></div>
      </section>

      <section className="card">
        <h2>Need to change something?</h2>
        <p style={{ margin: 0 }}>
          {isOrganizer
            ? 'To change your own name or email, add another organizer to your group, or hand the group over to someone else, write to the Anthony team:'
            : 'To change your parish’s name, address, map location or diocese, or your own name or email, write to the Anthony team:'}
        </p>
        <p style={{ margin: 0 }}><a href={`mailto:${TEAM_EMAIL}`}><strong>{TEAM_EMAIL}</strong></a></p>
        <p className="small muted" style={{ margin: 0 }}>
          {isOrganizer
            ? 'Your group’s details, meeting times and events you can change yourself on your group’s page.'
            : 'Times, schedule changes, phone, website and bulletin links you can change yourself on your parish page.'}
        </p>
      </section>

      {settingUp ? (
        <TwoFactor optional onCancel={() => setSettingUp(false)} onDone={() => { setSettingUp(false); setMessage('Two-step sign-in is on. You’ll be asked for a code each time you sign in.'); }} />
      ) : (
        <section className="card">
          <h2>Two-step sign-in</h2>
          <p style={{ margin: 0 }}>
            {access.has_mfa
              ? 'On. Each time you sign in, you also enter a code from your authenticator app.'
              : 'Off. Turn it on to ask for a code from an app on your phone each time you sign in. Recommended.'}
          </p>
          {message && <div className="banner ok">{message}</div>}
          <div className="row">
            {access.has_mfa
              ? <ConfirmButton label="Turn off" className="secondary" question="Turn off two-step sign-in? Only your password will protect your account." onConfirm={turnOff} />
              : <button onClick={() => { setMessage(null); setSettingUp(true); }}>Turn on two-step sign-in</button>}
          </div>
        </section>
      )}
    </>
  );
}

const STATUS_TEXT: Record<string, { title: string; body: string }> = {
  pending_email_verification: { title: 'Confirm your email', body: 'Open the link we emailed you to confirm your address. Your request then goes to the Anthony team.' },
  pending_review: { title: 'Request received', body: 'Thank you. The Anthony team is checking your request and will email you when it’s approved, usually within a few days.' },
  invited: { title: 'Invite waiting', body: 'Open the invite link you were emailed to finish setting up your account.' },
  rejected: { title: 'Request not approved', body: 'Your request wasn’t approved. If you think this is a mistake, write to the Anthony team; we can let you apply again.' },
  deactivated: { title: 'Account deactivated', body: 'This account can no longer change information on Anthony. Contact the Anthony team if you need access again.' },
  none: { title: 'No parish account', body: 'This sign-in isn’t linked to a parish or admin account. If you were invited, open the invite link from your email.' },
};

/** What someone sees when their account can't do anything (yet): their request and its progress. */
export function AccountStatusPage({ access }: { access: Access }) {
  const { signOut, session, refresh } = useAuth();
  const { requests, names, load } = useMyRequests();
  const [mayReapply, setMayReapply] = useState(false);
  const [resent, setResent] = useState(false);
  useEffect(() => {
    if (access.status !== 'rejected') return;
    void supabase.from('account').select('may_reapply').maybeSingle()
      .then(({ data }) => setMayReapply(!!(data as { may_reapply?: boolean } | null)?.may_reapply));
  }, [access.status]);

  const t = STATUS_TEXT[access.status] ?? STATUS_TEXT.none!;
  const waitingForAnswer = requests?.some((r) => r.status === 'needs_info');
  return (
    <div className="card login" style={{ maxWidth: 560 }}>
      <h1>{waitingForAnswer ? 'We have a question' : t.title}</h1>
      <p style={{ margin: 0 }}>{waitingForAnswer ? 'Before we can give you access, please answer the question below.' : t.body}</p>
      {access.status === 'rejected' && access.status_reason && <p className="small" style={{ margin: 0 }}>Reason: {access.status_reason}</p>}
      {access.status === 'pending_email_verification' && (
        resent ? <div className="banner ok">Sent. Check your inbox (and spam folder).</div> : (
          <button className="secondary" onClick={async () => {
            await supabase.auth.resend({ type: 'signup', email: session!.user.email!, options: { emailRedirectTo: siteUrl() } });
            setResent(true);
          }}>Send the email again</button>
        )
      )}
      {requests?.filter((r) => r.status !== 'pending_email_verification').map((r) => (
        <RequestCard key={r.id} r={r} names={names} onChange={load} />
      ))}
      {access.status === 'rejected' && mayReapply && access.role !== 'organizer' && (
        <div className="stack">
          <h2>Apply again</h2>
          <RequestParishesForm exclude={[]} onSent={async () => { await load(); await refresh(); }} />
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>Signed in as {session?.user.email} · Questions? <a href={`mailto:${TEAM_EMAIL}`}>{TEAM_EMAIL}</a></p>
      <button className="secondary" onClick={() => void signOut()}>Sign out</button>
    </div>
  );
}
