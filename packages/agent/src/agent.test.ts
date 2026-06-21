import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoToolExecutor, runRecoveryAgent, type RecoveryAgentContext } from './index.js'

const context: RecoveryAgentContext = {
  disruptionId: 'd1', bookingId: 'b1', userId: 'u1', flightNum: 'AA100', origin: 'JFK', destination: 'LHR',
  disruptionType: 'cancelled', reason: 'ATC restrictions', autoRecover: true, autoFileEU261: true, autoFileCardClaim: true,
  cabinClass: 'business', seatPreference: 'window', passengerCount: 2, hasHotel: true, hasCarRental: true, contactsCount: 2,
}

test('agent observes, replans, and completes only relevant actions', async () => {
  const result = await runRecoveryAgent({ context, execute: createDemoToolExecutor(context) })
  assert.equal(result.status, 'completed')
  assert.deepEqual(result.toolsUsed.slice(0, 4), ['inspect_trip', 'search_alternative_flights', 'rank_alternatives', 'rebook_flight'])
  assert.equal(result.toolsUsed.includes('file_eu261'), false)
  assert.equal(result.toolsUsed.includes('file_card_claim'), true)
  assert.ok(result.trace.some((event) => event.kind === 'observation'))
})

test('agent stops for approval instead of booking when policy forbids it', async () => {
  const guarded = { ...context, autoRecover: false }
  const result = await runRecoveryAgent({ context: guarded, execute: createDemoToolExecutor(guarded) })
  assert.equal(result.status, 'needs_approval')
  assert.equal(result.toolsUsed.includes('rebook_flight'), false)
})
