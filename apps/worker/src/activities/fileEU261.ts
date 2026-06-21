import { db } from '@floyage/db'
import type { RecoveryInput } from '@floyage/types'

// TODO: Implement with AirHelp B2B (Phase 1) → own engine (Phase 2)
export async function fileEU261(input: RecoveryInput): Promise<{ status: string; detail: string }> {
  console.log('[fileEU261] starting', { disruptionId: input.disruptionId })

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'file_eu261' },
    data: { status: 'running', startedAt: new Date() },
  })

  // TODO: implement — AirHelp B2B (Phase 1) → own engine (Phase 2)

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'file_eu261' },
    data: { status: 'success', completedAt: new Date(),
            result: { note: 'stub' } },
  })

  return { status: 'stub', detail: 'Implement: AirHelp B2B (Phase 1) → own engine (Phase 2)' }
}
