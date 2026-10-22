import type { Session } from '@supabase/supabase-js';
import { useEffect, useState, type ReactNode } from 'react';
import { AuthContext, type AdminAccess, type AuthState } from './auth-context';
import { supabase } from './db';

/** Admin access is decided by the database: an active admin account AND a two-factor session. */
async function checkAccess(): Promise<AdminAccess> {
  const { data } = await supabase.rpc('admin_access');
  return data === 'ok' || data === 'needs_mfa' ? data : 'none';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [adminAccess, setAdminAccess] = useState<AdminAccess>('none');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const apply = (s: Session | null) => {
      setSession(s);
      if (!s) {
        setAdminAccess('none');
        setLoading(false);
        return;
      }
      void checkAccess().then((a) => {
        setAdminAccess(a);
        setLoading(false);
      });
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => apply(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    session,
    isAdmin: adminAccess === 'ok',
    adminAccess,
    refresh: async () => setAdminAccess(await checkAccess()),
    loading,
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return error ? 'That email and password did not match.' : null;
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
