/**
 * Where the admin site lives. '/' on Netlify and this Mac; '/Anthony-_App/admin/' on GitHub Pages,
 * which serves the site from a sub-folder (set at build time by ADMIN_BASE, see vite.config.ts).
 */
export const BASE = import.meta.env.BASE_URL;

/** A full address on this admin site, for links sent by email (invites, sign-up, password reset). */
export function siteUrl(path = ''): string {
  return `${window.location.origin}${BASE}${path.replace(/^\//, '')}`;
}

/** A file in public/ (logos, icons). */
export function asset(path: string): string {
  return `${BASE}${path.replace(/^\//, '')}`;
}
