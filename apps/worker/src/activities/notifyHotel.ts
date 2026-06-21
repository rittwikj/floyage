import { db } from '@floyage/db'
import type { RecoveryInput } from '@floyage/types'

// TODO: Implement with Hotel PMS direct or Amadeus
export async function notifyHotel(input: RecoveryInput): Promise<{ status: string; detail: string }> {
  console.log('[notifyHotel] starting', { disruptionId: input.disruptionId })

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'notify_hotel' },
    data: { status: 'running', startedAt: new Date() },
  })

  // TODO: implement — Hotel PMS direct or Amadeus

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'notify_hotel' },
    data: { status: 'success', completedAt: new Date(),
            result: { note: 'stub' } },
  })

  return { status: 'stub', detail: 'Implement: Hotel PMS direct or Amadeus' }
}
