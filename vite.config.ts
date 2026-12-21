import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { offline } from './scripts/offline-plugin.ts'

/**
 * Prevent Vite's SPA fallback from returning index.html (200 text/html) for
 * missing local model files under /models/.
 */
function strictLocalModels(): Plugin {
  const createMiddleware = (rootDir: string, base: string) => {
    const modelsPrefix = `${base.replace(/\/?$/, '/')}models/`
    const modelsDir = path.resolve(rootDir, 'models')
    return (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void }, next: () => void) => {
      const rawUrl = req.url ?? ''
      let pathname: string
      try {
        pathname = decodeURIComponent(rawUrl.split('?', 1)[0])
      } catch {
        next()
        return
      }
      if (!pathname.startsWith(modelsPrefix)) {
        next()
        return
      }
      const relative = pathname.slice(modelsPrefix.length)
      const target = path.resolve(modelsDir, relative)
      if (!target.startsWith(modelsDir + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        res.statusCode = 404
        res.setHeader('content-type', 'text/plain; charset=utf-8')
        res.end(`Model file not found: ${pathname}`)
        return
      }
      next()
    }
  }

  return {
    name: 'strict-local-models',
    configureServer(server) {
      server.middlewares.use(createMiddleware(server.config.publicDir, server.config.base))
    },
    configurePreviewServer(server) {
      const outDir = path.resolve(server.config.root, server.config.build.outDir)
      server.middlewares.use(createMiddleware(outDir, server.config.base))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), tailwindcss(), strictLocalModels(), offline()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
