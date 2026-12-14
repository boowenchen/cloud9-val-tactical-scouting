import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Only local Vite servers can serve exports. Never stage them in the static build.
function localExports(server: ViteDevServer | PreviewServer) {
  const root = server.config.root
  const dirs = ['public/derived', 'public/derived/web-data', '../derived/web-data']
  const candidates = dirs.map((path) => resolve(root, path))
  server.middlewares.use((req, res, next) => {
    const path = req.url?.split('?')[0] ?? ''
    if (!path.startsWith('/derived/') && !path.startsWith('/data/')) return next()
    res.setHeader('Cache-Control', 'no-store')
    const match = /^\/derived\/(index|operator_profiles|utility_heatmaps|utility_sides)\.json$/.exec(
      path,
    )
    if (process.env.VITE_PUBLIC_DEMO_ONLY !== '1' && match) {
      const dir = candidates.find((d) => existsSync(resolve(d, 'index.json')))
      const file = dir && resolve(dir, match[1] + '.json')
      if (file && existsSync(file)) {
        res.setHeader('Content-Type', 'application/json')
        res.end(readFileSync(file))
        return
      }
    }
    res.statusCode = 404
    res.end()
  })
}

export default defineConfig({
  base: './',
  build: {
    copyPublicDir: false,
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Cache each map separately while loading the same artwork for every visitor.
        manualChunks(id) {
          if (id.includes('/public/agents/')) return 'portraits'
          const map = id.match(/\/public\/maps\/([a-z]+)/)
          if (map) return 'map-' + map[1]
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'scouting-assets',
      configureServer: localExports,
      configurePreviewServer: localExports,
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'cloud9.svg',
          source: readFileSync('public/cloud9.svg'),
        })
      },
    },
  ],
})
