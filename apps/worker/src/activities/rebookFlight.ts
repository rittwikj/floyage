import { db } from '@floyage/db'
import type { RecoveryInput } from '@floyage/types'
import Pusher from 'pusher'

// TODO: Replace with real Duffel integration (see docs/activities.md)
export async function rebookFlight(input: RecoveryInput): Promise<{ status: string; detail: string }> {
  console.log('[rebookFlight] starting', { disruptionId: input.disruptionId })

  // Update step status in DB
  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'rebook_flight' },
    data: { status: 'running', startedAt: new Date() },
  })

  // TODO: Call Duffel API to find + book best alternative
  // const duffel = new Duffel({ token: process.env.DUFFEL_API_KEY! })
  // const offerRequest = await duffel.offerRequests.create({ ... })
  // const best = offerRequest.data.offers[0]
  // const order = await duffel.orders.create({ selected_offers: [best.id], ... })

  // Mark step complete
  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'rebook_flight' },
    data: { status: 'success', completedAt: new Date(),
            result: { note: 'stub — implement with Duffel' } },
  })

  return { status: 'stub', detail: 'Implement with Duffel API — see apps/worker/src/activities/rebookFlight.ts' }
}
