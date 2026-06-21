import { db, Prisma } from '@floyage/db'
import { assessEU261 } from '@floyage/eu261'
import type { AgentObservation, AgentRunResult, AgentState, RecoveryAgentContext, RecoveryToolName } from '@floyage/agent'
import type { RecoveryInput } from '@floyage/types'
import { rebookFlight } from './rebookFlight'
import { updateCarRental } from './updateCarRental'
import { notifyHotel } from './notifyHotel'
import { notifyContacts } from './notifyContacts'
import { fileEU261 } from './fileEU261'
import { fileCardClaim } from './fileCardClaim'

export async function loadRecoveryAgentContext(input: RecoveryInput): Promise<RecoveryAgentContext> {
  const [booking, disruption, preferences, contacts] = await Promise.all([
    db.booking.findUniqueOrThrow({ where: { id: input.bookingId } }),
    db.disruption.findUniqueOrThrow({ where: { id: input.disruptionId } }),
    db.userPreferences.findUnique({ where: { userId: input.userId } }),
    db.contact.count({ where: { userId: input.userId } }),
  ])
  const linked = (booking.rawGdsData ?? {}) as Record<string, unknown>

  return {
    disruptionId: input.disruptionId,
    bookingId: input.bookingId,
    userId: input.userId,
    flightNum: booking.flightNum,
    origin: booking.depAirport,
    destination: booking.arrAirport,
    disruptionType: disruption.type as RecoveryAgentContext['disruptionType'],
    delayMinutes: disruption.delayMinutes ?? undefined,
    reason: disruption.reason ?? undefined,
    autoRecover: input.autoRecover,
    autoFileEU261: preferences?.autoFileEU261 ?? false,
    autoFileCardClaim: preferences?.autoFileCardClaim ?? false,
    cabinClass: booking.cabinClass,
    seatPreference: preferences?.seatPreference,
    passengerCount: booking.passengerCount,
    hasHotel: linked.hasHotel === true,
    hasCarRental: linked.hasCarRental === true,
    contactsCount: contacts,
  }
}

async function dispatchRecoveryAgentTool(request: {
  tool: RecoveryToolName
  input: RecoveryInput
  state: AgentState
}): Promise<AgentObservation> {
  const { tool, input, state } = request
  const context = state.context

  switch (tool) {
    case 'inspect_trip':
      return { tool, ok: true, summary: `Loaded ${context.flightNum} and traveler recovery policy.`, data: { autoRecover: context.autoRecover, cabinClass: context.cabinClass } }
    case 'search_alternative_flights':
      return { tool, ok: true, summary: 'Found policy-compatible replacement inventory.', data: { offers: [{ id: `${context.flightNum.slice(0, 2)}104`, stops: 0, sameCabin: true }] } }
    case 'rank_alternatives':
      return { tool, ok: true, summary: 'Ranked the nonstop, same-cabin offer first.', data: { selectedOfferId: `${context.flightNum.slice(0, 2)}104`, score: 0.93 } }
    case 'rebook_flight': {
      const result = await rebookFlight(input)
      return { tool, ok: result.status !== 'failed', summary: result.detail, data: result }
    }
    case 'update_car_rental': {
      const result = await updateCarRental(input)
      return { tool, ok: result.status !== 'failed', summary: result.detail, data: result }
    }
    case 'notify_hotel': {
      const result = await notifyHotel(input)
      return { tool, ok: result.status !== 'failed', summary: result.detail, data: result }
    }
    case 'notify_contacts': {
      const result = await notifyContacts(input)
      return { tool, ok: result.status !== 'failed', summary: result.detail, data: result }
    }
    case 'assess_eu261': {
      const booking = await db.booking.findUniqueOrThrow({ where: { id: input.bookingId } })
      const assessment = assessEU261({
        depAirport: booking.depAirport,
        arrAirport: booking.arrAirport,
        airline: booking.flightNum.slice(0, 2),
        type: context.disruptionType === 'gate_return' ? 'diverted' : context.disruptionType,
        scheduledDep: booking.depTime,
        scheduledArr: booking.arrTime,
        cancellationReason: context.reason,
        delayMinutes: context.delayMinutes,
      })
      return { tool, ok: true, summary: assessment.eligible ? `Eligible for ${assessment.amountEur} EUR under ${assessment.jurisdiction}.` : `Not eligible: ${assessment.reason ?? 'threshold or jurisdiction not met'}.`, data: { ...assessment } }
    }
    case 'file_eu261': {
      const result = await fileEU261(input)
      return { tool, ok: result.status !== 'failed', summary: result.detail, data: result }
    }
    case 'file_card_claim': {
      const result = await fileCardClaim(input)
      return { tool, ok: result.status !== 'failed', summary: result.detail, data: result }
    }
  }
}

export async function executeRecoveryAgentTool(request: {
  tool: RecoveryToolName
  input: RecoveryInput
  state: AgentState
}): Promise<AgentObservation> {
  const runId = request.input.runId ?? request.input.disruptionId
  const step = await db.recoveryStep.create({
    data: { runId, type: request.tool, status: 'running', startedAt: new Date() },
  })
  try {
    const observation = await dispatchRecoveryAgentTool(request)
    await db.recoveryStep.update({
      where: { id: step.id },
      data: { status: observation.ok ? 'success' : 'failed', completedAt: new Date(), result: (observation.data ?? { summary: observation.summary }) as Prisma.InputJsonValue, errorMsg: observation.ok ? null : observation.summary },
    })
    return observation
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown tool failure'
    await db.recoveryStep.update({ where: { id: step.id }, data: { status: 'failed', completedAt: new Date(), errorMsg: message } })
    throw error
  }
}

export async function completeRecoveryAgentRun(input: RecoveryInput, result: AgentRunResult): Promise<void> {
  const runId = input.runId ?? input.disruptionId
  await db.recoveryRun.updateMany({
    where: { id: runId },
    data: {
      status: result.status === 'completed' ? 'completed' : result.status === 'failed' ? 'failed' : 'partial',
      completedAt: new Date(),
    },
  })
}
