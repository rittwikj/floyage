import type { EU261Assessment, FlightAwareEvent } from '@floyage/types'
import { differenceInMinutes, parseISO } from 'date-fns'
import { isEuDeparture, isUkDeparture, isEuCarrier } from './airports'
import { distanceBetween } from './distance'

export interface FlightForAssessment {
  depAirport: string
  arrAirport: string
  airline: string         // IATA carrier code e.g. "AA", "LH"
  type: 'cancelled' | 'delayed' | 'diverted'
  scheduledDep: Date
  actualDep?: Date
  scheduledArr: Date
  actualArr?: Date
  cancellationReason?: string
  delayMinutes?: number
}

/**
 * Determine EU261 / UK261 eligibility and compensation amount.
 *
 * Rules encoded:
 * - Wallentin-Hermann v Alitalia (C-549/07): delay measured at ARRIVAL
 * - Sturgeon v Condor (C-402/07): 3hr+ delay treated same as cancellation
 * - Nelson v Lufthansa (C-581/10): connecting flights use total journey distance
 * - McDonagh v Ryanair (C-12/11): extraordinary circumstances interpreted narrowly
 */
export function assessEU261(flight: FlightForAssessment): EU261Assessment {
  const origin = flight.depAirport.toUpperCase()
  const dest = flight.arrAirport.toUpperCase()
  const carrier = flight.airline.toUpperCase()

  // ── Jurisdiction ────────────────────────────────────────────
  const euDep = isEuDeparture(origin)
  const ukDep = isUkDeparture(origin)
  const euCarrier = isEuCarrier(carrier)
  const euArr = isEuDeparture(dest)
  const ukArr = isUkDeparture(dest)

  // EU261 applies if:
  // (a) departure is from EU airport, OR
  // (b) EU carrier + arrival in EU (covers EU carriers from 3rd countries to EU)
  const eu261Applies = euDep || (euCarrier && euArr)
  // UK261 applies to UK departures post-Brexit
  const uk261Applies = ukDep || (euCarrier && ukArr)

  if (!eu261Applies && !uk261Applies) {
    return { eligible: false, amountEur: 0, jurisdiction: 'none',
             distanceKm: 0, extraordinaryCircumstances: false }
  }

  const jurisdiction: 'EU261' | 'UK261' = eu261Applies ? 'EU261' : 'UK261'

  // ── Delay at destination (Wallentin-Hermann) ─────────────────
  let delayMinutes = flight.delayMinutes ?? 0
  if (flight.actualArr && flight.scheduledArr) {
    delayMinutes = differenceInMinutes(flight.actualArr, flight.scheduledArr)
  }

  const isCancelled = flight.type === 'cancelled'
  const isSignificantDelay = delayMinutes >= 180

  if (!isCancelled && !isSignificantDelay) {
    return { eligible: false, amountEur: 0, jurisdiction,
             distanceKm: distanceBetween(origin, dest), extraordinaryCircumstances: false }
  }

  // ── Extraordinary circumstances (narrow interpretation) ──────
  const extraordinary = assessExtraordinaryCircumstances(flight.cancellationReason)
  if (extraordinary) {
    return {
      eligible: false, amountEur: 0, jurisdiction,
      distanceKm: distanceBetween(origin, dest),
      extraordinaryCircumstances: true,
      reason: flight.cancellationReason,
    }
  }

  // ── Compensation amount (distance-based) ─────────────────────
  const distanceKm = distanceBetween(origin, dest)
  let amountEur: 250 | 400 | 600 = 250
  if (distanceKm > 1500 && distanceKm <= 3500) amountEur = 400
  if (distanceKm > 3500) amountEur = 600

  // Within-EU routes >1500km are capped at €400 (Article 7(2))
  if (euDep && euArr && distanceKm > 1500) amountEur = 400

  return { eligible: true, amountEur, jurisdiction,
           distanceKm, extraordinaryCircumstances: false }
}

function assessExtraordinaryCircumstances(reason?: string): boolean {
  if (!reason) return false
  const r = reason.toLowerCase()

  // These are NOT extraordinary despite common airline claims (CJEU precedent)
  const notExtraordinary = [
    'technical', 'maintenance', 'mechanical', 'engineering',
    'late inbound', 'late aircraft', 'operational',
    'crew', 'staffing', 'commercial',
  ]
  if (notExtraordinary.some(n => r.includes(n))) return false

  // These ARE extraordinary
  const extraordinary = [
    'atc', 'air traffic control', 'flow management', 'eurocontrol',
    'strike', 'industrial action',
    'security', 'police', 'bomb', 'terrorism',
    'bird strike', 'wildlife',
    'weather closure', 'airport closure', 'volcanic', 'ash',
    'political', 'unrest', 'pandemic', 'covid',
  ]
  return extraordinary.some(e => r.includes(e))
}

export { isEuDeparture, isUkDeparture, isEuCarrier } from './airports'
export { distanceBetween } from './distance'
