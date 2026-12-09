import type { Session } from '@supabase/supabase-js';
import { createContext, useContext } from 'react';

export type AccountStatus =
  | 'pending_email_verification' | 'pending_review' | 'invited' | 'active' | 'rejected' | 'deactivated' | 'none';

/** What the database says the signed-in person may do (the `my_access` function). */
export interface Access {
  account_id?: string;
  role: 'admin' | 'parish_manager' | 'organizer' | null;
  status: AccountStatus;
  status_reason?: string | null;
  full_name?: string | null;
  /** 'ok' = nothing to do; 'needs_code' = enter the authenticator code; 'needs_setup' = admins must set it up. */
  mfa?: 'ok' | 'needs_code' | 'needs_setup';
  has_mfa?: boolean;
  parishes?: { id: string; name: string; city: string }[];
  /** Organizers: the groups they run. */
  groups?: { id: string; name: string; city: string | null }[];
}

export const NO_ACCESS: Access = { role: null, status: 'none' };

export interface AuthState {
  session: Session | null;
  access: Access;
  /** Active admin, signed in with two-factor. */
  isAdmin: boolean;
  /** Active parish manager (with two-factor if they turned it on). */
  isManager: boolean;
  /** Active organizer of independent groups (with two-factor if they turned it on). */
  isOrganizer: boolean;
  /** Re-checks access, e.g. right after two-factor succeeds or an invite is accepted. */
  refresh: () => Promise<void>;
  loading: boolean;
  signIn: (email: string, password: string, captchaToken?: string | null) => Promise<string | null>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
