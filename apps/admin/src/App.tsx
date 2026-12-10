import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useMatch } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { useAuth } from './lib/auth-context';
import { Logo } from './components/Logo';
import { configError, supabase } from './lib/db';
import { Accounts } from './pages/Accounts';
import { CheckParish } from './pages/CheckParish';
import { Checks } from './pages/Checks';
import { Coverage } from './pages/Coverage';
import { Sources } from './pages/Sources';
import { Dioceses } from './pages/Dioceses';
import { Invite } from './pages/Invite';
import { Login } from './pages/Login';
import { RequestAccess } from './pages/MyRequests';
import { QUEUE_CHANGED, Requests } from './pages/Requests';
import { READINGS_CHANGED, Readings } from './pages/Readings';
import { Verify } from './pages/Verify';
import { ImportParishes } from './pages/ImportParishes';
import { Signup } from './pages/Signup';
import { ForgotPassword, ResetPassword } from './pages/ResetPassword';
import { AccountStatusPage, MyAccount, MyParishes } from './pages/Manager';
import { GroupEdit, IndependentGroups, MyGroups } from './pages/Organizer';
import { TwoFactor } from './pages/TwoFactor';
import { ParishEdit } from './pages/ParishEdit';
import { ParishList } from './pages/ParishList';
import { BASE } from './lib/site';

/** A count of things waiting for an admin, shown on the menu. Re-checked on every page change. */
function WaitingBadge({ rpc = 'admin_waiting_count', event = QUEUE_CHANGED }: { rpc?: string; event?: string }) {
  const [n, setN] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    const check = () => void supabase.rpc(rpc).then(({ data }) => setN((data as number | null) ?? 0));
    check();
    window.addEventListener(event, check);
    return () => window.removeEventListener(event, check);
  }, [pathname, rpc, event]);
  return n ? <span className="pill warn badge" aria-label={`${n} waiting`}>{n}</span> : null;
}

function Shell() {
  const { session, access, isAdmin, isManager, isOrganizer, loading, signOut } = useAuth();
  const invite = useMatch('/invite/:token');
  const signup = useMatch('/signup');
  const forgot = useMatch('/forgot');
  const reset = useMatch('/reset');
  if (configError) return <main><div className="banner error">{configError}</div></main>;
  if (loading) return <main><p className="muted">Loading…</p></main>;
  // Invite links work signed in or out: the page handles both.
  if (invite) return <main><Invite token={invite.params.token!} /></main>;
  if (signup) return session ? <Navigate to="/" replace /> : <main><Signup /></main>;
  if (forgot) return session ? <Navigate to="/" replace /> : <main><ForgotPassword /></main>;
  // The reset link signs the person in; they choose a password before two-factor is asked for.
  if (reset) return <main><ResetPassword /></main>;
  if (!session) return <Login />;
  if (access.status === 'active' && (access.mfa === 'needs_code' || access.mfa === 'needs_setup')) return <TwoFactor />;
  if (!isAdmin && !isManager && !isOrganizer) return <AccountStatusPage access={access} />;
  const roleName = isAdmin ? 'Admin' : isOrganizer ? 'Group Organizer' : 'Parish Manager';

  const topbar = (nav: React.ReactNode) => (
    <header className="topbar">
      <NavLink to="/" className="brand" aria-label={`Anthony ${roleName}`}>
        {/* Narrow screens show the icon alone; wider ones the wordmark and the site's role. */}
        <span className="brand-icon"><Logo variant="icon" height={32} /></span>
        <span className="brand-full"><Logo height={26} /><span className="brand-role">{roleName}</span></span>
      </NavLink>
      <nav>{nav}</nav>
      <span className="small muted topbar-email">{session.user.email}</span>
      <button className="quiet" onClick={() => void signOut()}>Sign out</button>
    </header>
  );

  if (isOrganizer) {
    return (
      <>
        {topbar(
          <>
            <NavLink to="/" end>{(access.groups?.length ?? 0) > 1 ? 'Your groups' : 'Your group'}</NavLink>
            <NavLink to="/account">Account</NavLink>
          </>,
        )}
        <main>
          <Routes>
            <Route path="/" element={<MyGroups />} />
            <Route path="/group/:id" element={<GroupEdit />} />
            <Route path="/account" element={<MyAccount />} />
            <Route path="*" element={<MyGroups />} />
          </Routes>
        </main>
      </>
    );
  }

  if (isManager) {
    const several = (access.parishes?.length ?? 0) > 1;
    return (
      <>
        {topbar(
          <>
            <NavLink to="/" end>{several ? 'Your parishes' : 'Your parish'}</NavLink>
            <NavLink to="/account">Account</NavLink>
          </>,
        )}
        <main>
          <Routes>
            <Route path="/" element={<MyParishes />} />
            <Route path="/parish/:id" element={<ParishEdit />} />
            <Route path="/account" element={<MyAccount />} />
            <Route path="/request" element={<RequestAccess />} />
            <Route path="*" element={<MyParishes />} />
          </Routes>
        </main>
      </>
    );
  }

  return (
    <>
      {topbar(
        <>
          <NavLink to="/requests">Requests <WaitingBadge /></NavLink>
          <NavLink to="/readings">Bulletins <WaitingBadge rpc="admin_open_readings" event={READINGS_CHANGED} /></NavLink>
          <NavLink to="/checks">Checks</NavLink>
          <NavLink to="/" end>Parishes</NavLink>
          <NavLink to="/groups">Groups</NavLink>
          <NavLink to="/sources">Sources</NavLink>
          <NavLink to="/accounts">Accounts</NavLink>
          <NavLink to="/coverage">Coverage</NavLink>
          <NavLink to="/dioceses">Dioceses</NavLink>
        </>,
      )}
      <main>
        <Routes>
          <Route path="/" element={<ParishList />} />
          <Route path="/parish/:id" element={<ParishEdit />} />
          <Route path="/dioceses" element={<Dioceses />} />
          <Route path="/checks" element={<Checks />} />
          <Route path="/check/:id" element={<CheckParish />} />
          <Route path="/coverage" element={<Coverage />} />
          <Route path="/sources" element={<Sources />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/requests" element={<Requests />} />
          <Route path="/readings" element={<Readings />} />
          <Route path="/readings/:id" element={<Verify />} />
          <Route path="/import" element={<ImportParishes />} />
          <Route path="/groups" element={<IndependentGroups />} />
          <Route path="/group/:id" element={<GroupEdit />} />
        </Routes>
      </main>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={BASE}>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  );
}
