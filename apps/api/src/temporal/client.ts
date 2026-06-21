import { Client, Connection } from '@temporalio/client'
import type { RecoveryInput } from '@floyage/types'

let client: Client | null = null

async function getClient(): Promise<Client> {
  if (client) return client
  const connection = await Connection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  })
  client = new Client({
    connection,
    namespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
  })
  return client
}

/** Start a recovery workflow for a detected disruption */
export async function triggerRecovery(input: RecoveryInput): Promise<string> {
  const c = await getClient()
  const handle = await c.workflow.start('recoveryWorkflow', {
    args: [input],
    taskQueue: 'floyage-recovery',
    workflowId: `recovery-${input.disruptionId}`,
  })
  console.log(`Temporal workflow started: ${handle.workflowId}`)
  return handle.workflowId
}
