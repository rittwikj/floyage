import type { FastifyPluginAsync } from 'fastify'
import {
  createDemoToolExecutor,
  runRecoveryAgent,
  type RecoveryAgentContext,
} from '@floyage/agent'

const demoContext: RecoveryAgentContext = {
  disruptionId: 'demo-disruption',
  bookingId: 'demo-booking',
  userId: 'demo-traveler',
  flightNum: 'AA100',
  origin: 'JFK',
  destination: 'LHR',
  disruptionType: 'cancelled',
  reason: 'LHR Air Traffic Control restrictions',
  delayMinutes: 0,
  autoRecover: true,
  autoFileEU261: true,
  autoFileCardClaim: true,
  cabinClass: 'business',
  seatPreference: 'window',
  passengerCount: 2,
  hasHotel: true,
  hasCarRental: true,
  contactsCount: 2,
}

const agentRoutes: FastifyPluginAsync = async (app) => {
  app.get('/agent', async () => ({
    name: 'Floyage Recovery Agent',
    architecture: 'durable observe-decide-act loop',
    planner: 'policy planner (model planner pluggable)',
    memory: 'per-run observations persisted in Temporal workflow history',
    guardrails: ['bounded turns', 'no repeated side effects', 'approval-aware booking', 'claim eligibility gating'],
    tools: ['inspect_trip', 'search_alternative_flights', 'rank_alternatives', 'rebook_flight', 'update_car_rental', 'notify_hotel', 'notify_contacts', 'assess_eu261', 'file_eu261', 'file_card_claim'],
  }))

  app.post('/agent/demo', async (req, reply) => {
    const overrides = (req.body ?? {}) as Partial<RecoveryAgentContext>
    const context = { ...demoContext, ...overrides }

    if (!['cancelled', 'delayed', 'diverted', 'gate_return'].includes(context.disruptionType)) {
      return reply.status(400).send({ error: 'Unsupported disruptionType' })
    }

    const result = await runRecoveryAgent({
      context,
      execute: createDemoToolExecutor(context),
      maxTurns: 14,
    })

    return { ok: result.status !== 'failed', mode: 'local-safe-demo', context, result }
  })
}

export default agentRoutes
