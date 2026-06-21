export type RecoveryToolName =
  | 'inspect_trip'
  | 'search_alternative_flights'
  | 'rank_alternatives'
  | 'rebook_flight'
  | 'update_car_rental'
  | 'notify_hotel'
  | 'notify_contacts'
  | 'assess_eu261'
  | 'file_eu261'
  | 'file_card_claim'

export interface RecoveryAgentContext {
  disruptionId: string
  bookingId: string
  userId: string
  flightNum: string
  origin: string
  destination: string
  disruptionType: 'cancelled' | 'delayed' | 'diverted' | 'gate_return'
  delayMinutes?: number
  reason?: string
  autoRecover: boolean
  autoFileEU261: boolean
  autoFileCardClaim: boolean
  cabinClass: string
  seatPreference?: string | null
  passengerCount: number
  hasHotel: boolean
  hasCarRental: boolean
  contactsCount: number
}

export interface AgentObservation {
  tool: RecoveryToolName
  ok: boolean
  summary: string
  data?: Record<string, unknown>
}

export interface AgentTraceEvent {
  turn: number
  kind: 'thought' | 'action' | 'observation' | 'guardrail' | 'complete'
  message: string
  tool?: RecoveryToolName
  data?: Record<string, unknown>
}

export interface AgentState {
  goal: string
  context: RecoveryAgentContext
  observations: AgentObservation[]
  trace: AgentTraceEvent[]
  turn: number
}

export type AgentDecision =
  | { type: 'act'; tool: RecoveryToolName; reason: string; input: Record<string, unknown> }
  | { type: 'complete'; reason: string; status: 'completed' | 'needs_approval' | 'partial' }

export interface AgentRunResult {
  status: 'completed' | 'needs_approval' | 'partial' | 'failed'
  summary: string
  turns: number
  toolsUsed: RecoveryToolName[]
  observations: AgentObservation[]
  trace: AgentTraceEvent[]
}

export interface RecoveryPlanner {
  decide(state: Readonly<AgentState>): Promise<AgentDecision> | AgentDecision
}

export type RecoveryToolExecutor = (
  tool: RecoveryToolName,
  input: Record<string, unknown>,
  state: Readonly<AgentState>,
) => Promise<AgentObservation>

const hasRun = (state: Readonly<AgentState>, tool: RecoveryToolName) =>
  state.observations.some((observation) => observation.tool === tool)

const succeeded = (state: Readonly<AgentState>, tool: RecoveryToolName) =>
  state.observations.some((observation) => observation.tool === tool && observation.ok)

/**
 * A deterministic recovery planner used for local operation and tests. It is a
 * genuine observe/decide/act policy: every next action depends on tool output,
 * traveler preferences, disruption severity, and safety policy.
 */
export class PolicyRecoveryPlanner implements RecoveryPlanner {
  decide(state: Readonly<AgentState>): AgentDecision {
    const { context } = state

    if (!hasRun(state, 'inspect_trip')) {
      return { type: 'act', tool: 'inspect_trip', reason: 'Ground the plan in the live itinerary and traveler policy.', input: {} }
    }

    const mustRebook = context.disruptionType === 'cancelled' || context.disruptionType === 'diverted' || (context.delayMinutes ?? 0) >= 120
    if (mustRebook && !hasRun(state, 'search_alternative_flights')) {
      return { type: 'act', tool: 'search_alternative_flights', reason: 'The original itinerary is no longer viable, so alternatives are required.', input: { preserveCabin: true } }
    }
    if (mustRebook && succeeded(state, 'search_alternative_flights') && !hasRun(state, 'rank_alternatives')) {
      return { type: 'act', tool: 'rank_alternatives', reason: 'Compare the observed offers against arrival time, cabin, stops, and cost.', input: { objective: 'earliest_arrival_within_policy' } }
    }
    if (mustRebook && succeeded(state, 'rank_alternatives') && !context.autoRecover && !hasRun(state, 'rebook_flight')) {
      return { type: 'complete', status: 'needs_approval', reason: 'A ranked replacement is ready, but booking requires traveler approval.' }
    }
    if (mustRebook && succeeded(state, 'rank_alternatives') && context.autoRecover && !hasRun(state, 'rebook_flight')) {
      return { type: 'act', tool: 'rebook_flight', reason: 'The policy-approved option can now be booked automatically.', input: { useRankedWinner: true } }
    }
    if (mustRebook && !succeeded(state, 'search_alternative_flights')) {
      return { type: 'complete', status: 'partial', reason: 'No safe replacement itinerary was found; preserve the failure for human escalation.' }
    }

    const itineraryReady = !mustRebook || succeeded(state, 'rebook_flight')
    if (itineraryReady && context.hasCarRental && !hasRun(state, 'update_car_rental')) {
      return { type: 'act', tool: 'update_car_rental', reason: 'Arrival changed and the linked car reservation must follow the new itinerary.', input: {} }
    }
    if (itineraryReady && context.hasHotel && !hasRun(state, 'notify_hotel')) {
      return { type: 'act', tool: 'notify_hotel', reason: 'Protect the hotel reservation from a late-arrival cancellation.', input: {} }
    }
    if (itineraryReady && context.contactsCount > 0 && !hasRun(state, 'notify_contacts')) {
      return { type: 'act', tool: 'notify_contacts', reason: 'Share the confirmed recovery outcome with opted-in contacts.', input: { count: context.contactsCount } }
    }
    if (!hasRun(state, 'assess_eu261')) {
      return { type: 'act', tool: 'assess_eu261', reason: 'Compensation eligibility depends on route, cause, and disruption severity.', input: {} }
    }
    const euAssessment = state.observations.find((item) => item.tool === 'assess_eu261')
    const euEligible = euAssessment?.data?.eligible === true
    if (euEligible && context.autoFileEU261 && !hasRun(state, 'file_eu261')) {
      return { type: 'act', tool: 'file_eu261', reason: 'The traveler is eligible and has authorized automatic filing.', input: { assessment: euAssessment?.data ?? {} } }
    }
    if (context.autoFileCardClaim && !hasRun(state, 'file_card_claim')) {
      return { type: 'act', tool: 'file_card_claim', reason: 'Check the saved card benefits as a separate recovery path.', input: {} }
    }

    const failed = state.observations.filter((item) => !item.ok)
    return {
      type: 'complete',
      status: failed.length ? 'partial' : 'completed',
      reason: failed.length
        ? `Recovery finished with ${failed.length} tool failure${failed.length === 1 ? '' : 's'} recorded for follow-up.`
        : 'All contextually relevant recovery actions completed.',
    }
  }
}

export async function runRecoveryAgent(options: {
  context: RecoveryAgentContext
  execute: RecoveryToolExecutor
  planner?: RecoveryPlanner
  maxTurns?: number
  onEvent?: (event: AgentTraceEvent) => Promise<void> | void
}): Promise<AgentRunResult> {
  const planner = options.planner ?? new PolicyRecoveryPlanner()
  const maxTurns = options.maxTurns ?? 14
  const state: AgentState = {
    goal: `Recover trip ${options.context.flightNum} from ${options.context.origin} to ${options.context.destination}`,
    context: options.context,
    observations: [],
    trace: [],
    turn: 0,
  }

  const emit = async (event: AgentTraceEvent) => {
    state.trace.push(event)
    await options.onEvent?.(event)
  }

  while (state.turn < maxTurns) {
    state.turn += 1
    const decision = await planner.decide(state)

    if (decision.type === 'complete') {
      await emit({ turn: state.turn, kind: 'complete', message: decision.reason, data: { status: decision.status } })
      return {
        status: decision.status,
        summary: decision.reason,
        turns: state.turn,
        toolsUsed: state.observations.map((item) => item.tool),
        observations: state.observations,
        trace: state.trace,
      }
    }

    if (state.observations.some((item) => item.tool === decision.tool)) {
      const message = `Planner attempted to repeat ${decision.tool}; the loop stopped to prevent runaway side effects.`
      await emit({ turn: state.turn, kind: 'guardrail', tool: decision.tool, message })
      return { status: 'failed', summary: message, turns: state.turn, toolsUsed: state.observations.map((item) => item.tool), observations: state.observations, trace: state.trace }
    }

    await emit({ turn: state.turn, kind: 'thought', tool: decision.tool, message: decision.reason })
    await emit({ turn: state.turn, kind: 'action', tool: decision.tool, message: `Calling ${decision.tool}`, data: decision.input })

    let observation: AgentObservation
    try {
      observation = await options.execute(decision.tool, decision.input, state)
    } catch (error) {
      observation = { tool: decision.tool, ok: false, summary: error instanceof Error ? error.message : 'Unknown tool failure' }
    }
    state.observations.push(observation)
    await emit({ turn: state.turn, kind: 'observation', tool: decision.tool, message: observation.summary, data: observation.data })
  }

  const summary = `Safety budget exhausted after ${maxTurns} turns.`
  await emit({ turn: state.turn, kind: 'guardrail', message: summary })
  return { status: 'failed', summary, turns: state.turn, toolsUsed: state.observations.map((item) => item.tool), observations: state.observations, trace: state.trace }
}

export function createDemoToolExecutor(context: RecoveryAgentContext): RecoveryToolExecutor {
  return async (tool) => {
    const results: Record<RecoveryToolName, AgentObservation> = {
      inspect_trip: { tool, ok: true, summary: `Loaded ${context.flightNum}, traveler preferences, linked reservations, and recovery permissions.`, data: { cabinClass: context.cabinClass, seatPreference: context.seatPreference, autoRecover: context.autoRecover } },
      search_alternative_flights: { tool, ok: true, summary: 'Found 3 same-day alternatives with confirmed inventory.', data: { offers: [{ id: 'AA104', arrivalDelayMinutes: 85, stops: 0, cabin: context.cabinClass, priceDeltaUsd: 0 }, { id: 'BA112', arrivalDelayMinutes: 55, stops: 0, cabin: context.cabinClass, priceDeltaUsd: 180 }, { id: 'AA142', arrivalDelayMinutes: 145, stops: 1, cabin: context.cabinClass, priceDeltaUsd: -40 }] } },
      rank_alternatives: { tool, ok: true, summary: 'Selected AA104: nonstop, same cabin, no fare difference, and within the arrival-time policy.', data: { selectedOfferId: 'AA104', score: 0.93, rationale: ['same cabin', 'nonstop', 'no fare increase'] } },
      rebook_flight: { tool, ok: true, summary: 'Rebooked onto AA104 and issued the replacement ticket.', data: { newFlightNum: 'AA104', confirmation: 'FLY-DEMO-104' } },
      update_car_rental: { tool, ok: true, summary: 'Shifted the rental pickup window to the new arrival time.', data: { provider: 'Demo Car', status: 'confirmed' } },
      notify_hotel: { tool, ok: true, summary: 'Hotel acknowledged late arrival and protected the room.', data: { status: 'acknowledged' } },
      notify_contacts: { tool, ok: true, summary: `Notified ${context.contactsCount} opted-in contact${context.contactsCount === 1 ? '' : 's'}.`, data: { delivered: context.contactsCount } },
      assess_eu261: { tool, ok: true, summary: 'Route is covered, but ATC restrictions are extraordinary circumstances; no EU261 claim should be filed.', data: { eligible: false, amountEur: 0, jurisdiction: 'EU261', reason: 'extraordinary_circumstances' } },
      file_eu261: { tool, ok: true, summary: 'Filed an EU261 claim with the supporting itinerary evidence.', data: { claimReference: 'EU-DEMO-261' } },
      file_card_claim: { tool, ok: true, summary: 'Filed the card trip-delay benefit with itinerary and disruption evidence.', data: { claimReference: 'CARD-DEMO-500', amountUsd: 500 } },
    }
    return results[tool]
  }
}
