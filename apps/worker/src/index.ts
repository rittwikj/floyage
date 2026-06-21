import 'dotenv/config'
import { NativeConnection, Worker } from '@temporalio/worker'
import * as activities from './activities'
import { createServer } from 'node:http'

async function run() {
  let ready = false
  const healthPort = Number.parseInt(process.env.WORKER_HEALTH_PORT ?? '3002', 10)
  const healthServer = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end('not found')
      return
    }
    res.setHeader('Content-Type', 'application/json')
    res.writeHead(ready ? 200 : 503).end(JSON.stringify({
      status: ready ? 'ready' : 'starting',
      service: 'floyage-worker',
      taskQueue: 'floyage-recovery',
    }))
  })

  const connection = await NativeConnection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  })
  const worker = await Worker.create({
    connection,
    workflowsPath: require.resolve('./workflows'),
    activities,
    taskQueue: 'floyage-recovery',
    maxConcurrentActivityTaskExecutions: 10,
  })

  await new Promise<void>((resolve, reject) => {
    healthServer.once('error', reject)
    healthServer.listen(healthPort, '0.0.0.0', () => resolve())
  })
  ready = true
  console.log('⚡ Temporal worker started → listening on floyage-recovery queue')
  try {
    await worker.run()
  } finally {
    ready = false
    healthServer.close()
    await connection.close()
  }
}

run().catch((err) => {
  console.error('Worker crashed:', err)
  process.exit(1)
})
