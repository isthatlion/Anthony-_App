import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Captcha, captchaRequired, type CaptchaHandle } from '../components/Captcha';
import { EMPTY_REQUEST, ParishRequestFields, requestPayload, requestProblem, type ParishRequest } from '../components/ParishRequestFields';
import { supabase, type ParishRole } from '../lib/db';
import { PARISH_ROLE_LABELS } from '../lib/labels';
import { Logo } from '../components/Logo';
import { siteUrl } from '../lib/site';

const MIN_PASSWORD = 10;

/**
 * Parish staff, or organizers of Catholic groups (part of a parish or independent), ask for access
 * (/signup; /signup?as=organizer opens the organizer form). The answers travel with the sign-up; the database
 * turns them into a request, which reaches our team only after the email is confirmed.
 */
export function Signup() {
  const [params] = useSearchParams();
  const [who, setWho] = useState<'parish' | 'organizer'>(params.get('as') === 'organizer' ? 'organizer' : 'parish');
  const organizer = who === 'organizer';
  const [groupName, setGroupName] = useState('');
  const [groupCity, setGroupCity] = useState('');
  const [groupWebsite, setGroupWebsite] = useState('');
  const [about, setAbout] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [parishRole, setParishRole] = useState<ParishRole | ''>('');
  const [request, setRequest] = useState<ParishRequest>(EMPTY_REQUEST);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [agree, setAgree] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const captcha = useRef<CaptchaHandle>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem =
      (!fullName.trim() && 'Enter your name.') ||
      (organizer
        ? (!groupName.trim() && 'Enter your group’s name.') ||
          (!groupCity.trim() && 'Enter the city where your group meets.') ||
          (groupWebsite.trim() && !/^https?:\/\/\S+$/i.test(groupWebsite.trim()) && 'Enter the website as a full address, starting with https://') ||
          (!about.trim() && 'Tell us a little about the group and your role in it.')
        : (!parishRole && 'Choose your role at the parish.') || requestProblem(request)) ||
      (password.length < MIN_PASSWORD && `Choose a password of at least ${MIN_PASSWORD} characters.`) ||
      (password !== confirm && 'The two passwords don’t match.') ||
      (!agree && (organizer ? 'Please confirm you organize this group.' : 'Please confirm you’re allowed to update this parish’s times.')) ||
      (captchaRequired && !token && 'Please complete the “I am human” check.') ||
      null;
    setError(problem);
    if (problem) return;

    setBusy(true);
    const { error: err } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        captchaToken: token ?? undefined,
        emailRedirectTo: siteUrl(),
        data: {
          anthony_signup: organizer
            ? {
                kind: 'organizer', full_name: fullName.trim(), phone: phone.trim() || null, message: about.trim(),
                new_group: { name: groupName.trim(), city: groupCity.trim(), website: groupWebsite.trim() || null },
              }
            : { full_name: fullName.trim(), phone: phone.trim() || null, parish_role: parishRole, ...requestPayload(request) },
        },
      },
    });
    setBusy(false);
    captcha.current?.reset();
    if (err) {
      if (/captcha/i.test(err.message)) return setError('Please complete the “I am human” check again.');
      if (err.status === 429) return setError('Too many sign-ups from this connection. Please wait an hour and try again.');
      if (/password/i.test(err.message)) return setError(err.message);
      return setError('Something went wrong. Please try again in a few minutes.');
    }
    // The same message whether or not the email already had an account, so the form can't be
    // used to find out who has one.
    setSentTo(email.trim());
  };

  if (sentTo) {
    return (
      <div className="card login">
        <div className="login-logo"><Logo layout="stacked" height={80} /></div>
        <h1>Check your email</h1>
        <p style={{ margin: 0 }}>
          We sent a link to <strong>{sentTo}</strong>. Open it to confirm your address. Your request then goes to the Anthony team.
        </p>
        <p style={{ margin: 0 }}>
          {organizer
            ? 'We check every group before giving access, usually within a few days. We’ll email you when it’s done; then you can add your group’s details and events.'
            : 'We check every request with the parish before giving access, usually within a few days. We’ll email you when it’s done.'}
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          No email after 10 minutes? Check your spam folder. If you already have an Anthony account, <Link to="/">sign in</Link> instead.
        </p>
      </div>
    );
  }

  return (
    <form className="card signup" onSubmit={submit} noValidate>
      <div className="login-logo"><Logo layout="stacked" height={80} /></div>
      <h1>{organizer ? 'List your Catholic group' : 'Keep your parish’s times up to date'}</h1>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>I’m signing up for</legend>
        <label className="check"><input type="radio" checked={!organizer} onChange={() => setWho('parish')} />A parish’s Mass and confession times: I’m on its staff or a volunteer there</label>
        <label className="check"><input type="radio" checked={organizer} onChange={() => setWho('organizer')} />A Catholic group I organize, part of a parish or independent (a young adults group, the Knights, a Bible study, a prayer group)</label>
      </fieldset>
      <p style={{ margin: 0 }}>
        {organizer
          ? 'Group organizers manage their own group on Anthony: when and where it meets, how to join, and its events. This is separate from the parish’s own account, so you can keep your group up to date yourself. If your group belongs to a parish, you can connect it so it also shows on the parish’s page. Tell us about yourself and the group; we’ll check it, then give you access.'
          : 'Parish staff and volunteers can update Mass, confession and other times on Anthony. Tell us who you are and which parish; we’ll check with the parish, then give you access.'}
      </p>

      <h2>About you</h2>
      <div className="grid2">
        <label className="field">Your name <input value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" maxLength={200} required /></label>
        {!organizer && (
          <label className="field">
            Role at the parish
            <select value={parishRole} onChange={(e) => setParishRole(e.target.value as ParishRole)} required>
              <option value="" disabled>Choose…</option>
              {Object.entries(PARISH_ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="grid2">
        <label className="field">
          <span>Email {!organizer && <span className="hint">(a parish address helps us check)</span>}</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label className="field"><span>Phone <span className="hint">(optional)</span></span>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" maxLength={50} />
        </label>
      </div>

      {organizer ? (
        <>
          <h2>Your group</h2>
          <div className="grid2">
            <label className="field">Group name <input value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={120} required /></label>
            <label className="field">City where it meets <input value={groupCity} onChange={(e) => setGroupCity(e.target.value)} maxLength={100} required /></label>
          </div>
          <label className="field"><span>Website or social page <span className="hint">(optional, helps us check)</span></span>
            <input type="url" value={groupWebsite} onChange={(e) => setGroupWebsite(e.target.value)} placeholder="https://…" maxLength={300} />
          </label>
          <label className="field">About the group and your role
            <span className="hint">Who it’s for, which parish it belongs to (if any), how long it’s been running, and someone who can vouch for it (a priest, the parish office).</span>
            <textarea rows={4} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={2000} required />
          </label>
        </>
      ) : (
        <>
          <h2>Your parish</h2>
          <ParishRequestFields value={request} onChange={setRequest} />
        </>
      )}

      <h2>Your password</h2>
      <div className="grid2">
        <label className="field"><span>Choose a password <span className="hint">(at least {MIN_PASSWORD} characters)</span></span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
        </label>
        <label className="field">Type it again
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </label>
      </div>

      <label className="check">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        {organizer
          ? 'I organize this group, it is Catholic, and I’m allowed to list it.'
          : 'I work or volunteer at this parish and I’m allowed to update its times.'}
      </label>
      <Captcha ref={captcha} onToken={setToken} onError={setError} />
      {error && <div className="banner error" role="alert">{error}</div>}
      <div className="row">
        <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Ask for access'}</button>
        <Link to="/" className="small">I already have an account</Link>
      </div>
    </form>
  );
}
