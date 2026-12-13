import { defineConfig } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
// Next exports the frontend. Vite packages it alongside the Express Worker.
export default defineConfig({ publicDir: 'out', plugins: [cloudflare()] })
