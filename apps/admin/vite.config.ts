import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // host: true also serves the admin site on this Mac's Wi-Fi address, for phones and tablets.
  server: { port: 5180, strictPort: true, host: true },
})
