import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import companion from './extension/manifest.json' with { type: 'json' }
import { existsSync } from 'node:fs'
import { scales } from './scripts/scales.ts'
import { squeeze } from './scripts/squeeze.ts'
import { stamp } from './scripts/stamp.ts'
import pkg from './package.json' with { type: 'json' }

const api = `localhost:${process.env.PORT ?? 3000}`

export default defineConfig({
  root: 'web',
  plugins: [react(), scales(), stamp(pkg.version, companion.version), squeeze()],
  define: { __VERSION__: JSON.stringify(pkg.version), __COMPANION__: JSON.stringify(companion.version), __SIGNED__: String(existsSync(`signed/companion-${companion.version}.xpi`)) },
  build: { outDir: '../dist', emptyOutDir: true, rolldownOptions: { output: { codeSplitting: { groups: [
    // Libraries hardly ever change, so browsers keep them across updates. Icons would be a file each otherwise.
    { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 3 },
    { name: 'motion', test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/, priority: 2 },
    { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/, priority: 1 },
    // All that's needed from the start, in one file.
    { name: 'app', tags: ['$initial'] },
  ] } } } },
  server: { fs: { allow: ['..'] }, proxy: { '/api': `http://${api}`, '/ws': { target: `ws://${api}`, ws: true } } },
})
