import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { nitro } from 'nitro/vite'
import viteReact from '@vitejs/plugin-react'

export default defineConfig({
  server: { port: 3000 },
  plugins: [
    tanstackStart(),
    // Nitro packages the server for a deployment target, chosen at build time
    // by the NITRO_PRESET environment variable (default: a Node server).
    nitro(),
    // React's Vite plugin must come after Start's plugin.
    viteReact(),
  ],
})
