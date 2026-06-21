import 'dotenv/config'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'

async function main() {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'warn' : 'info',
      transport:
        process.env.NODE_ENV !== 'production'
          ? { target: 'pino-pretty', options: { colorize: true } }
          : undefined,
    },
  })

  // ── Plugins ────────────────────────────────────────────────────
  await app.register(cors, {
    origin: Array.from(new Set([
      process.env.WEB_URL ?? 'http://localhost:3000',
      'http://localhost:3000',
      'http://localhost:3002',
    ])),
    credentials: true,
  })
  await app.register(helmet)

  // ── Health check ───────────────────────────────────────────────
  app.get('/health', async () => ({
    status: 'ok',
    service: 'floyage-api',
    ts: new Date().toISOString(),
  }))

  // ── Routes ─────────────────────────────────────────────────────
  // Uncomment each as you implement it:

  await app.register(import('./routes/webhooks/flightaware'), { prefix: '/webhooks' })
  await app.register(import('./routes/nlp'),                  { prefix: '/api' })
  await app.register(import('./routes/dashboard'),            { prefix: '/api' })
  await app.register(import('./routes/agent'),                { prefix: '/api' })
  // await app.register(import('./routes/recovery'),             { prefix: '/api' })
  // await app.register(import('./routes/claims'),               { prefix: '/api' })
  await app.register(import('./routes/billing'),              { prefix: '/api' })
  // await app.register(import('./routes/bookings'),             { prefix: '/api' })
  // await app.register(import('./routes/chat'),                 { prefix: '/api' })

  // ── Start ──────────────────────────────────────────────────────
  const port = parseInt(process.env.PORT ?? '3001')
  await app.listen({ port, host: '0.0.0.0' })
  console.log(`🚀 API running → http://localhost:${port}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
