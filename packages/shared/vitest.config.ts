import { defineConfig } from 'vitest/config';

// Run under a zone far from Toronto so any accidental use of the host
// timezone shows up as a test failure.
process.env.TZ = 'Asia/Tokyo';

export default defineConfig({ test: { env: { TZ: 'Asia/Tokyo' } } });
