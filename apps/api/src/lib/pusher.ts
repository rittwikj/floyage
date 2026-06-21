import Pusher from 'pusher'

export const pusher = new Pusher({
  appId: process.env.PUSHER_APP_ID!,
  key: process.env.PUSHER_KEY!,
  secret: process.env.PUSHER_SECRET!,
  cluster: process.env.PUSHER_CLUSTER!,
  useTLS: true,
})

/** Push a recovery step update to the browser in real-time */
export async function pushStepUpdate(runId: string, payload: object) {
  await pusher.trigger(`recovery-${runId}`, 'step-update', payload)
}

/** Push a completion event when recovery finishes */
export async function pushRecoveryComplete(runId: string, payload: object) {
  await pusher.trigger(`recovery-${runId}`, 'recovery-complete', payload)
}
