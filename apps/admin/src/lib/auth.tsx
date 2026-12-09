import type { Session } from '@supabase/supabase-js';
import { useEffect, useState, type ReactNode } from 'react';
import { AuthContext, NO_ACCESS, type Access, type AuthState } from './auth-context';
import { supabase } from './db';

/** Access is decided by the database: account role and status, assignments, and two-factor. */
async function checkAccess(): Promise<Access> {
  const { data } = await supabase.rpc('my_access');
  return (data as Access | null) ?? NO_ACCESS;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [access, setAccess] = useState<Access>(NO_ACCESS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const apply = (s: Session | null) => {
      setSession(s);
      if (!s) {
        setAccess(NO_ACCESS);
        setLoading(false);
        return;
      }
      void checkAccess().then((a) => {
        setAccess(a);
        setLoading(false);
      });
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // This runs while Supabase holds its sign-in lock (e.g. renewing an expired session).
      // Database calls made here would wait for that lock forever, so make them just after.
      setTimeout(() => {
        if (event === 'SIGNED_IN') void supabase.rpc('touch_login');
        // Token refreshes don't change access; re-checking on each would flash the loading screen.
        if (event !== 'TOKEN_REFRESHED') apply(s);
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const mfaOk = access.mfa === 'ok';
  const value: AuthState = {
    session,
    access,
    isAdmin: access.role === 'admin' && access.status === 'active' && mfaOk,
    isManager: access.role === 'parish_manager' && access.status === 'active' && mfaOk,
    isOrganizer: access.role === 'organizer' && access.status === 'active' && mfaOk,
    refresh: async () => setAccess(await checkAccess()),
    loading,
    signIn: async (email, password, captchaToken) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captchaToken ?? undefined } });
      if (!error) return null;
      if (/captcha/i.test(error.message)) return 'Please complete the “I am human” check.';
      if (error.status === 429) return 'Too many attempts. Wait a few minutes, then try again.';
      if (/not confirmed/i.test(error.message)) return 'Confirm your email first: open the link we sent you.';
      return 'That email and password did not match.';
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
