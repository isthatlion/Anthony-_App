import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useMatch } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { useAuth } from './lib/auth-context';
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
import { Signup } from './pages/Signup';
import { AccountStatusPage, MyAccount, MyParishes } from './pages/Manager';
import { TwoFactor } from './pages/TwoFactor';
import { ParishEdit } from './pages/ParishEdit';
import { ParishList } from './pages/ParishList';

/** Requests waiting for an admin, shown on the menu. Re-checked on every page change. */
function WaitingBadge() {
  const [n, setN] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    const check = () => void supabase.rpc('admin_waiting_count').then(({ data }) => setN((data as number | null) ?? 0));
    check();
    window.addEventListener(QUEUE_CHANGED, check);
    return () => window.removeEventListener(QUEUE_CHANGED, check);
  }, [pathname]);
  return n ? <span className="pill warn badge" aria-label={`${n} waiting`}>{n}</span> : null;
}

function Shell() {
  const { session, access, isAdmin, isManager, loading, signOut } = useAuth();
  const invite = useMatch('/invite/:token');
  const signup = useMatch('/signup');
  if (configError) return <main><div className="banner error">{configError}</div></main>;
  if (loading) return <main><p className="muted">Loading…</p></main>;
  // Invite links work signed in or out: the page handles both.
  if (invite) return <main><Invite token={invite.params.token!} /></main>;
  if (signup) return session ? <Navigate to="/" replace /> : <main><Signup /></main>;
  if (!session) return <Login />;
  if (access.status === 'active' && (access.mfa === 'needs_code' || access.mfa === 'needs_setup')) return <TwoFactor />;
  if (!isAdmin && !isManager) return <AccountStatusPage access={access} />;

  const topbar = (nav: React.ReactNode) => (
    <header className="topbar">
      <NavLink to="/" className="brand">{isAdmin ? 'Anthony · Admin' : 'Anthony · Parish Manager'}</NavLink>
      <nav>{nav}</nav>
      <span className="small muted topbar-email">{session.user.email}</span>
      <button className="quiet" onClick={() => void signOut()}>Sign out</button>
    </header>
  );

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
          <NavLink to="/checks">Checks</NavLink>
          <NavLink to="/" end>Parishes</NavLink>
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
        </Routes>
      </main>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  );
}
