import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * Pe Vercel, fișierele din `api/` rulează ca funcții. În `npm run dev` le servim din Vite,
 * cu aceleași variabile din `.env.local` (inclusiv SUPABASE_SECRET_KEY, care nu ajunge în browser).
 */
function apiRoutes(): Plugin {
  return {
    name: 'sigma-api',
    configureServer(server) {
      for (const [key, value] of Object.entries(loadEnv(server.config.mode, process.cwd(), ''))) {
        process.env[key] ??= value
      }
      server.middlewares.use(async (req, res, next) => {
        const route = req.url?.match(/^\/api\/([\w-]+)(?:[?#]|$)/)?.[1]
        if (!route) return next()
        try {
          const module = await server.ssrLoadModule(`/api/${route}.ts`)
          const handler = module[req.method ?? 'GET'] as ((request: Request) => Promise<Response>) | undefined
          if (!handler) {
            res.statusCode = 405
            return res.end()
          }
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const headers = new Headers()
          for (const [key, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') headers.set(key, value)
          }
          const response = await handler(new Request(new URL(req.url!, 'http://localhost'), {
            method: req.method,
            headers,
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }))
          res.statusCode = response.status
          response.headers.forEach((value, key) => res.setHeader(key, value))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), apiRoutes()],
})
