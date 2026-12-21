import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const api = `localhost:${process.env.PORT ?? 3000}`

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': `http://${api}`, '/ws': { target: `ws://${api}`, ws: true } } },
})
