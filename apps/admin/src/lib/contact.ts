/**
 * Where parish managers write to change anything they can't edit themselves (name, address,
 * map location, diocese, their own name or email). Placeholder until the team address exists:
 * set VITE_TEAM_EMAIL in the admin site's environment.
 */
export const TEAM_EMAIL: string = import.meta.env.VITE_TEAM_EMAIL || 'team@anthony.example';
