import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { useAuth } from './lib/auth-context';
import { configError } from './lib/db';
import { CheckParish } from './pages/CheckParish';
import { Checks } from './pages/Checks';
import { Coverage } from './pages/Coverage';
import { Sources } from './pages/Sources';
import { Dioceses } from './pages/Dioceses';
import { Login } from './pages/Login';
import { TwoFactor } from './pages/TwoFactor';
import { ParishEdit } from './pages/ParishEdit';
import { ParishList } from './pages/ParishList';

function Shell() {
  const { session, isAdmin, adminAccess, loading, signOut } = useAuth();
  if (configError) return <main><div className="banner error">{configError}</div></main>;
  if (loading) return <main><p className="muted">Loading…</p></main>;
  if (!session) return <Login />;
  if (adminAccess === 'needs_mfa') return <TwoFactor />;
  if (!isAdmin) return <Login notAdmin />;

  return (
    <>
      <header className="topbar">
        <NavLink to="/" className="brand">Anthony · Admin</NavLink>
        <nav>
          <NavLink to="/checks">Checks</NavLink>
          <NavLink to="/" end>Parishes</NavLink>
          <NavLink to="/sources">Sources</NavLink>
          <NavLink to="/coverage">Coverage</NavLink>
          <NavLink to="/dioceses">Dioceses</NavLink>
        </nav>
        <span className="small muted">{session.user.email}</span>
        <button className="quiet" onClick={() => void signOut()}>Sign out</button>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<ParishList />} />
          <Route path="/parish/:id" element={<ParishEdit />} />
          <Route path="/dioceses" element={<Dioceses />} />
          <Route path="/checks" element={<Checks />} />
          <Route path="/check/:id" element={<CheckParish />} />
          <Route path="/coverage" element={<Coverage />} />
          <Route path="/sources" element={<Sources />} />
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
