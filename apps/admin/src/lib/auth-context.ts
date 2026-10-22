import type { Session } from '@supabase/supabase-js';
import { createContext, useContext } from 'react';

/** 'ok' = admin signed in with two-factor; 'needs_mfa' = admin, two-factor still to do; 'none' = not an admin. */
export type AdminAccess = 'ok' | 'needs_mfa' | 'none';

export interface AuthState {
  session: Session | null;
  isAdmin: boolean;
  adminAccess: AdminAccess;
  /** Re-checks access, e.g. right after two-factor succeeds. */
  refresh: () => Promise<void>;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
