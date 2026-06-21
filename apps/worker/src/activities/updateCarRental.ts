import { db } from '@floyage/db'
import type { RecoveryInput } from '@floyage/types'

// TODO: Implement with Trawex / Amadeus Car API
export async function updateCarRental(input: RecoveryInput): Promise<{ status: string; detail: string }> {
  console.log('[updateCarRental] starting', { disruptionId: input.disruptionId })

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'update_car_rental' },
    data: { status: 'running', startedAt: new Date() },
  })

  // TODO: implement — Trawex / Amadeus Car API

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'update_car_rental' },
    data: { status: 'success', completedAt: new Date(),
            result: { note: 'stub' } },
  })

  return { status: 'stub', detail: 'Implement: Trawex / Amadeus Car API' }
}
