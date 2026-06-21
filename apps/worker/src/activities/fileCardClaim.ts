import { db } from '@floyage/db'
import type { RecoveryInput } from '@floyage/types'

// TODO: Implement with Stripe BIN + BIN DB → issuer API (Phase 2)
export async function fileCardClaim(input: RecoveryInput): Promise<{ status: string; detail: string }> {
  console.log('[fileCardClaim] starting', { disruptionId: input.disruptionId })

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'file_card_claim' },
    data: { status: 'running', startedAt: new Date() },
  })

  // TODO: implement — Stripe BIN + BIN DB → issuer API (Phase 2)

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'file_card_claim' },
    data: { status: 'success', completedAt: new Date(),
            result: { note: 'stub' } },
  })

  return { status: 'stub', detail: 'Implement: Stripe BIN + BIN DB → issuer API (Phase 2)' }
}
