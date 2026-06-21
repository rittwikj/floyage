import { proxyActivities, log } from '@temporalio/workflow'
import type { RecoveryInput } from '@floyage/types'
import type * as activities from '../activities'

const {
  rebookFlight,
  updateCarRental,
  notifyHotel,
  notifyContacts,
  fileEU261,
  fileCardClaim,
} = proxyActivities<typeof activities>({
  startToCloseTimeout: '5 minutes',
  retry: {
    maximumAttempts: 3,
    initialInterval: '10 seconds',
    backoffCoefficient: 2,
    maximumInterval: '60 seconds',
  },
})

export async function recoveryWorkflow(input: RecoveryInput): Promise<void> {
  log.info('Recovery workflow started', { disruptionId: input.disruptionId })

  // ── Step 1: Rebook flight (sequential — all other steps depend on this)
  const rebookResult = await rebookFlight(input)
  log.info('Flight rebooked', { result: rebookResult })

  // ── Steps 2–4: Run in parallel (independent of each other)
  const parallelResults = await Promise.allSettled([
    updateCarRental(input),
    notifyHotel(input),
    notifyContacts(input),
  ])

  parallelResults.forEach((r, i) => {
    const stepName = ['updateCarRental', 'notifyHotel', 'notifyContacts'][i]
    if (r.status === 'rejected') {
      log.warn(`${stepName} failed — continuing recovery`, { reason: r.reason })
    }
  })

  // ── Steps 5–6: File claims (need confirmed rebook details)
  await Promise.allSettled([
    fileEU261(input),
    fileCardClaim(input),
  ])

  log.info('Recovery workflow completed', { disruptionId: input.disruptionId })
}
