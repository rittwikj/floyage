import { db } from '@floyage/db'
import type { RecoveryInput } from '@floyage/types'

// TODO: Implement with Twilio SMS + WhatsApp
export async function notifyContacts(input: RecoveryInput): Promise<{ status: string; detail: string }> {
  console.log('[notifyContacts] starting', { disruptionId: input.disruptionId })

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'notify_contacts' },
    data: { status: 'running', startedAt: new Date() },
  })

  // TODO: implement — Twilio SMS + WhatsApp

  await db.recoveryStep.updateMany({
    where: { runId: input.runId ?? input.disruptionId, type: 'notify_contacts' },
    data: { status: 'success', completedAt: new Date(),
            result: { note: 'stub' } },
  })

  return { status: 'stub', detail: 'Implement: Twilio SMS + WhatsApp' }
}
