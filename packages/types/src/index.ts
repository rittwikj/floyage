// ── Core domain types for Floyage ─────────────────────────────

export type BookingStatus = 'confirmed' | 'disrupted' | 'rebooked' | 'cancelled' | 'completed'
export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first'
export type BookingSource = 'manual' | 'email_parse' | 'duffel' | 'amadeus' | 'sabre'
export type DisruptionType = 'cancelled' | 'delayed' | 'diverted' | 'gate_return'
export type RecoveryStatus = 'pending' | 'running' | 'completed' | 'failed' | 'partial'
export type RecoveryStepType =
  | 'rebook_flight' | 'update_car_rental' | 'notify_hotel'
  | 'notify_contacts' | 'file_eu261' | 'file_card_claim'
export type StepStatus = 'pending' | 'running' | 'success' | 'failed' | 'skipped'
export type ClaimType = 'eu261' | 'card_insurance' | 'travel_insurance' | 'baggage'
export type ClaimStatus = 'pending' | 'submitted' | 'accepted' | 'rejected' | 'paid' | 'escalated'

export interface Booking {
  id: string
  userId: string
  pnr: string
  airline: string
  flightNum: string
  depAirport: string
  arrAirport: string
  depTime: Date
  arrTime: Date
  status: BookingStatus
  passengerCount: number
  cabinClass: CabinClass
  source: BookingSource
}

export interface Disruption {
  id: string
  bookingId: string
  type: DisruptionType
  detectedAt: Date
  reason?: string
  delayMinutes?: number
  resolvedAt?: Date
}

export interface RecoveryRun {
  id: string
  disruptionId: string
  userId: string
  status: RecoveryStatus
  startedAt: Date
  completedAt?: Date
  steps: RecoveryStep[]
  valueRecoveredCents: number
  temporalWorkflowId?: string
}

export interface RecoveryStep {
  id: string
  runId: string
  type: RecoveryStepType
  status: StepStatus
  startedAt?: Date
  completedAt?: Date
  result?: Record<string, unknown>
  errorMessage?: string
}

export interface Claim {
  id: string
  userId: string
  bookingId: string
  type: ClaimType
  amountCents: number
  currency: string
  status: ClaimStatus
  providerRef?: string
  notes?: string
  filedAt?: Date
  paidAt?: Date
}

export interface EU261Assessment {
  eligible: boolean
  amountEur: 0 | 250 | 400 | 600
  jurisdiction: 'EU261' | 'UK261' | 'none'
  distanceKm: number
  extraordinaryCircumstances: boolean
  reason?: string
}

export interface UserPreferences {
  seatPreference: 'window' | 'aisle' | 'middle' | null
  homeAirport: string | null
  cabinClass: CabinClass
  autoRecoverEnabled: boolean
  autoFileEU261: boolean
  autoFileCardClaim: boolean
  ktn?: string
}

export interface Contact {
  id: string
  userId: string
  name: string
  phone: string
  email?: string
  relationship: 'manager' | 'spouse' | 'colleague' | 'family' | 'other'
}

export interface NlpSearchParams {
  origin: string
  destination: string
  departDate: string
  returnDate: string | null
  passengers: number
  cabinClass: CabinClass
  maxBudget: number | null
  seatPref: 'window' | 'aisle' | 'middle' | null
  addHotel: boolean
  addCar: boolean
}

export interface RecoveryInput {
  disruptionId: string
  bookingId: string
  userId: string
  autoRecover: boolean
  runId?: string
}

export interface StepUpdate {
  runId: string
  stepId: string
  stepType: RecoveryStepType
  status: StepStatus
  result?: Record<string, unknown>
}

export interface FlightAwareEvent {
  type: 'cancelled' | 'diverted' | 'delayed' | 'departed' | 'arrived' | 'filed'
  ident: string
  ident_iata?: string
  origin: { code: string; code_iata: string }
  destination: { code: string; code_iata: string }
  scheduled_out?: string
  actual_out?: string
  scheduled_in?: string
  actual_in?: string
  departure_delay?: number
  arrival_delay?: number
  cancelled?: boolean
  reason?: string
}
