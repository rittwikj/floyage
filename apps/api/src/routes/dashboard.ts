import type { FastifyPluginAsync } from 'fastify'
import { db } from '@floyage/db'

const dashboardRoutes: FastifyPluginAsync = async (app) => {
  // Get aggregated dashboard stats
  app.get('/dashboard/stats', async (req, reply) => {
    try {
      // Find default mock user or check query param
      const clerkId = (req.query as any).clerkId || 'mock-clerk-id'
      const user = await db.user.findFirst({
        where: { OR: [{ clerkId }, { id: 'mock-user-id' }] }
      })

      if (!user) {
        // Return static mock data if DB isn't seeded
        return reply.send({
          claimsFiled: 2,
          valueRecovered: '$850.00',
          csatScore: '98%',
          avgRecoveryTime: '2.4 hours',
          isMock: true
        })
      }

      const claims = await db.claim.findMany({ where: { userId: user.id } })
      const recoveryRuns = await db.recoveryRun.findMany({ where: { userId: user.id } })

      const claimsFiled = claims.length
      const totalRecoveredCents = recoveryRuns.reduce((sum, run) => sum + run.valueRecoveredCents, 0)
      const valueRecovered = `$${(totalRecoveredCents / 100).toFixed(2)}`

      return reply.send({
        claimsFiled,
        valueRecovered,
        csatScore: '98%',
        avgRecoveryTime: '2.4 hours',
        isMock: false
      })
    } catch (err: unknown) {
      return reply.status(500).send({ error: err instanceof Error ? err.message : 'Database error' })
    }
  })

  // Get active recoveries / runs
  app.get('/dashboard/recoveries', async (req, reply) => {
    try {
      const clerkId = (req.query as any).clerkId || 'mock-clerk-id'
      const user = await db.user.findFirst({
        where: { OR: [{ clerkId }, { id: 'mock-user-id' }] }
      })

      if (!user) {
        // Return static mock recoveries
        return reply.send([
          {
            id: 'mock-run-1',
            status: 'running',
            startedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
            valueRecoveredCents: 65000,
            disruption: {
              type: 'cancelled',
              reason: 'LHR Air Traffic Control restrictions',
              booking: {
                flightNum: 'AA100',
                depAirport: 'JFK',
                arrAirport: 'LHR',
              }
            },
            steps: [
              { type: 'detect_disruption', status: 'success', completedAt: new Date(Date.now() - 3500 * 1000).toISOString() },
              { type: 'rebook_flight', status: 'success', completedAt: new Date(Date.now() - 2500 * 1000).toISOString(), result: { newFlightNum: 'AA104', departureTime: '2026-06-22T21:00:00Z' } },
              { type: 'notify_contacts', status: 'success', completedAt: new Date(Date.now() - 2400 * 1000).toISOString() },
              { type: 'file_eu261', status: 'running', startedAt: new Date(Date.now() - 2300 * 1000).toISOString() },
              { type: 'file_card_claim', status: 'pending' },
            ]
          }
        ])
      }

      const runs = await db.recoveryRun.findMany({
        where: { userId: user.id },
        include: {
          disruption: {
            include: { booking: true }
          },
          steps: true
        },
        orderBy: { startedAt: 'desc' }
      })

      return reply.send(runs)
    } catch (err: unknown) {
      return reply.status(500).send({ error: err instanceof Error ? err.message : 'Database error' })
    }
  })

  // Get past claims
  app.get('/dashboard/claims', async (req, reply) => {
    try {
      const clerkId = (req.query as any).clerkId || 'mock-clerk-id'
      const user = await db.user.findFirst({
        where: { OR: [{ clerkId }, { id: 'mock-user-id' }] }
      })

      if (!user) {
        // Return static mock claims
        return reply.send([
          {
            id: 'mock-claim-1',
            type: 'eu261',
            amountCents: 65000,
            currency: 'EUR',
            status: 'pending',
            filedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
            booking: { flightNum: 'AA100', depAirport: 'JFK', arrAirport: 'LHR' }
          },
          {
            id: 'mock-claim-2',
            type: 'card_delay',
            amountCents: 20000,
            currency: 'USD',
            status: 'paid',
            filedAt: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
            paidAt: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
            booking: { flightNum: 'AF1681', depAirport: 'LHR', arrAirport: 'CDG' }
          }
        ])
      }

      const claims = await db.claim.findMany({
        where: { userId: user.id },
        include: { booking: true },
        orderBy: { createdAt: 'desc' }
      })

      return reply.send(claims)
    } catch (err: unknown) {
      return reply.status(500).send({ error: err instanceof Error ? err.message : 'Database error' })
    }
  })

  // Seed mock database records
  app.post('/dashboard/seed', async (req, reply) => {
    try {
      // 1. Create or get user
      const clerkId = (req.body as any)?.clerkId || 'mock-clerk-id'
      const user = await db.user.upsert({
        where: { clerkId },
        create: {
          id: 'mock-user-id',
          clerkId,
          email: 'traveler@example.com',
          name: 'Alex Mercer',
          phone: '+15550199',
        },
        update: {}
      })

      // 2. Create User Preferences
      await db.userPreferences.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          seatPreference: 'window',
          homeAirport: 'JFK',
          cabinClass: 'business',
          autoRecoverEnabled: true,
          autoFileEU261: true,
          autoFileCardClaim: true,
        },
        update: {}
      })

      // 3. Create BIN Benefits
      await db.binBenefit.upsert({
        where: { binPrefix: '411111' },
        create: {
          binPrefix: '411111',
          cardName: 'Chase Sapphire Reserve',
          issuer: 'Chase',
          network: 'Visa',
          tripDelayDailyUsd: 500,
          tripCancelMaxUsd: 10000,
          baggageDelayUsd: 100,
          baggageDelayHours: 6,
          tripDelayHours: 6,
          autoFileEligible: true,
        },
        update: {}
      })

      // 4. Create User Card
      const card = await db.userCard.findFirst({
        where: { userId: user.id }
      })
      if (!card) {
        await db.userCard.create({
          data: {
            userId: user.id,
            bin: '411111',
            cardName: 'Chase Sapphire Reserve',
            last4: '9988',
            network: 'Visa',
          }
        })
      }

      // Clear existing bookings/claims for a clean seed
      await db.booking.deleteMany({ where: { userId: user.id } })

      // 5. Create Bookings
      const booking1 = await db.booking.create({
        data: {
          userId: user.id,
          pnr: 'XYZ789',
          airline: 'American Airlines',
          flightNum: 'AA100',
          depAirport: 'JFK',
          arrAirport: 'LHR',
          depTime: new Date(Date.now() + 24 * 3600 * 1000), // departing tomorrow
          arrTime: new Date(Date.now() + 32 * 3600 * 1000),
          status: 'confirmed',
          passengerCount: 2,
          cabinClass: 'business',
        }
      })

      const booking2 = await db.booking.create({
        data: {
          userId: user.id,
          pnr: 'ABC123',
          airline: 'Delta Air Lines',
          flightNum: 'DL450',
          depAirport: 'SFO',
          arrAirport: 'JFK',
          depTime: new Date(Date.now() + 5 * 24 * 3600 * 1000),
          arrTime: new Date(Date.now() + 5.5 * 24 * 3600 * 1000),
          status: 'confirmed',
          passengerCount: 1,
          cabinClass: 'economy',
        }
      })

      const booking3 = await db.booking.create({
        data: {
          userId: user.id,
          pnr: 'QWE456',
          airline: 'Air France',
          flightNum: 'AF1681',
          depAirport: 'LHR',
          arrAirport: 'CDG',
          depTime: new Date(Date.now() - 5 * 24 * 3600 * 1000),
          arrTime: new Date(Date.now() - 4.9 * 24 * 3600 * 1000),
          status: 'completed',
          passengerCount: 1,
          cabinClass: 'premium_economy',
        }
      })

      // 6. Create Disruption
      const disruption = await db.disruption.create({
        data: {
          bookingId: booking1.id,
          type: 'cancelled',
          reason: 'LHR Air Traffic Control restrictions',
        }
      })

      // 7. Create Recovery Run and Steps
      const run = await db.recoveryRun.create({
        data: {
          disruptionId: disruption.id,
          userId: user.id,
          status: 'running',
          valueRecoveredCents: 65000,
          startedAt: new Date(Date.now() - 3600 * 1000),
        }
      })

      await db.recoveryStep.createMany({
        data: [
          { runId: run.id, type: 'detect_disruption', status: 'success', completedAt: new Date(Date.now() - 3500 * 1000) },
          { runId: run.id, type: 'rebook_flight', status: 'success', completedAt: new Date(Date.now() - 2500 * 1000), result: { newFlightNum: 'AA104', departureTime: '2026-06-22T21:00:00Z' } },
          { runId: run.id, type: 'notify_contacts', status: 'success', completedAt: new Date(Date.now() - 2400 * 1000) },
          { runId: run.id, type: 'file_eu261', status: 'running', startedAt: new Date(Date.now() - 2300 * 1000) },
          { runId: run.id, type: 'file_card_claim', status: 'pending' },
        ]
      })

      // 8. Create Claims
      await db.claim.create({
        data: {
          userId: user.id,
          bookingId: booking1.id,
          type: 'eu261',
          amountCents: 65000,
          currency: 'EUR',
          status: 'pending',
          filedAt: new Date(Date.now() - 3600 * 1000),
        }
      })

      await db.claim.create({
        data: {
          userId: user.id,
          bookingId: booking3.id,
          type: 'card_delay',
          amountCents: 20000,
          currency: 'USD',
          status: 'paid',
          filedAt: new Date(Date.now() - 5 * 24 * 3600 * 1000),
          paidAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
        }
      })

      return reply.send({ success: true, seeded: true })
    } catch (err: unknown) {
      return reply.status(500).send({ error: err instanceof Error ? err.message : 'Database error' })
    }
  })
}

export default dashboardRoutes
