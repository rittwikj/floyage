import 'dotenv/config'
import { Worker } from '@temporalio/worker'
import * as activities from './activities'

async function run() {
  const worker = await Worker.create({
    workflowsPath: require.resolve('./workflows'),
    activities,
    taskQueue: 'floyage-recovery',
    maxConcurrentActivityTaskExecutions: 10,
  })

  console.log('⚡ Temporal worker started → listening on floyage-recovery queue')
  await worker.run()
}

run().catch((err) => {
  console.error('Worker crashed:', err)
  process.exit(1)
})
