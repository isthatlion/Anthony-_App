import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './lib/auth';
import { useAuth } from './lib/auth-context';
import { configError } from './lib/db';
import { Dioceses } from './pages/Dioceses';
import { Login } from './pages/Login';
import { ParishEdit } from './pages/ParishEdit';
import { ParishList } from './pages/ParishList';

function Shell() {
  const { session, isAdmin, loading, signOut } = useAuth();
  if (configError) return <main><div className="banner error">{configError}</div></main>;
  if (loading) return <main><p className="muted">Loading…</p></main>;
  if (!session) return <Login />;
  if (!isAdmin) return <Login notAdmin />;

  return (
    <>
      <header className="topbar">
        <NavLink to="/" className="brand">Parish Finder · Admin</NavLink>
        <nav>
          <NavLink to="/" end>Parishes</NavLink>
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
