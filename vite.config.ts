import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import companion from './extension/manifest.json' with { type: 'json' }
import { existsSync } from 'node:fs'
import pkg from './package.json' with { type: 'json' }

const api = `localhost:${process.env.PORT ?? 3000}`

export default defineConfig({
  root: 'web',
  plugins: [react()],
  define: { __VERSION__: JSON.stringify(pkg.version), __COMPANION__: JSON.stringify(companion.version), __SIGNED__: String(existsSync(`signed/companion-${companion.version}.xpi`)) },
  build: { outDir: '../dist', emptyOutDir: true },
  server: { fs: { allow: ['..'] }, proxy: { '/api': `http://${api}`, '/ws': { target: `ws://${api}`, ws: true } } },
})
