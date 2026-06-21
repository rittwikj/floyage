import { proxyActivities, log } from '@temporalio/workflow'
import { runRecoveryAgent, type AgentState, type RecoveryToolName } from '@floyage/agent'
import type { RecoveryInput } from '@floyage/types'
import type * as activities from '../activities'

const { loadRecoveryAgentContext, executeRecoveryAgentTool, completeRecoveryAgentRun } = proxyActivities<typeof activities>({
  startToCloseTimeout: '5 minutes',
  retry: { maximumAttempts: 3, initialInterval: '5 seconds', backoffCoefficient: 2, maximumInterval: '30 seconds' },
})

/** Durable agent loop: Temporal persists every decision and observation in history. */
export async function recoveryWorkflow(input: RecoveryInput): Promise<void> {
  const context = await loadRecoveryAgentContext(input)
  log.info('Recovery agent started', { disruptionId: input.disruptionId, goal: `${context.origin}-${context.destination}` })

  const result = await runRecoveryAgent({
    context,
    maxTurns: 14,
    execute: (tool: RecoveryToolName, _toolInput: Record<string, unknown>, state: Readonly<AgentState>) =>
      executeRecoveryAgentTool({ tool, input, state: state as AgentState }),
    onEvent: (event) => log.info(`agent.${event.kind}`, { turn: event.turn, tool: event.tool, message: event.message }),
  })

  await completeRecoveryAgentRun(input, result)
  log.info('Recovery agent finished', { disruptionId: input.disruptionId, status: result.status, turns: result.turns })
}
