import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves the admin site from a sub-folder (scripts/pages/build.sh sets it).
  base: process.env.ADMIN_BASE ?? '/',
  // host: true also serves the admin site on this Mac's Wi-Fi address, for phones and tablets.
  // '.local' allows the Mac's network name (e.g. http://Leos-Mac-mini.local:5180): password-reset
  // and confirmation links can return there, but Supabase refuses to send them to an IP address.
  server: { port: 5180, strictPort: true, host: true, allowedHosts: ['.local'] },
})
