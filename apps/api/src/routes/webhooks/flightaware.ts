import type { FastifyPluginAsync } from 'fastify'
import { db } from '@floyage/db'
import { triggerRecovery } from '../../temporal/client'
import type { FlightAwareEvent } from '@floyage/types'

const DISRUPTION_TYPES = new Set(['cancelled', 'diverted', 'delayed'])
const MIN_DELAY_SECONDS = 1800 // 30 minutes

const flightawareWebhook: FastifyPluginAsync = async (app) => {
  app.post('/flightaware', async (req, reply) => {
    const event = req.body as FlightAwareEvent

    // Only process disruption events
    if (!DISRUPTION_TYPES.has(event.type)) {
      return reply.send({ ok: true, skipped: true })
    }

    // Ignore minor delays
    if (event.type === 'delayed' && (event.departure_delay ?? 0) < MIN_DELAY_SECONDS) {
      return reply.send({ ok: true, skipped: 'delay_below_threshold' })
    }

    const flightNum = event.ident_iata ?? event.ident

    // Find all confirmed bookings on this flight
    const bookings = await db.booking.findMany({
      where: {
        flightNum: { equals: flightNum, mode: 'insensitive' },
        depTime: { gte: new Date() },
        status: 'confirmed',
      },
      include: { user: { include: { preferences: true } } },
    })

    if (bookings.length === 0) {
      return reply.send({ ok: true, matched: 0 })
    }

    // Process each affected booking
    const results = await Promise.allSettled(
      bookings.map(async (booking) => {
        // Create disruption record
        const disruption = await db.disruption.create({
          data: {
            bookingId: booking.id,
            type: event.type,
            reason: event.reason ?? null,
            delayMinutes:
              event.type === 'delayed' ? Math.round((event.departure_delay ?? 0) / 60) : null,
          },
        })

        // Update booking status
        await db.booking.update({
          where: { id: booking.id },
          data: { status: 'disrupted' },
        })

        const run = await db.recoveryRun.create({
          data: {
            disruptionId: disruption.id,
            userId: booking.userId,
            status: 'running',
          },
        })

        // Start Temporal recovery workflow
        const workflowId = await triggerRecovery({
          disruptionId: disruption.id,
          bookingId: booking.id,
          userId: booking.userId,
          autoRecover: booking.user.preferences?.autoRecoverEnabled ?? true,
          runId: run.id,
        })

        await db.recoveryRun.update({ where: { id: run.id }, data: { temporalWorkflowId: workflowId } })

        return { bookingId: booking.id, disruptionId: disruption.id, workflowId }
      })
    )

    const succeeded = results.filter((r) => r.status === 'fulfilled').length
    app.log.info(
      { flightNum, total: bookings.length, succeeded },
      'FlightAware webhook processed'
    )

    return reply.send({ ok: true, matched: bookings.length, processed: succeeded })
  })

  // Manual disruption trigger for testing (dev only)
  app.post('/flightaware/test', async (req, reply) => {
    if (process.env.NODE_ENV === 'production') {
      return reply.status(403).send({ error: 'Not available in production' })
    }
    const { flightNum, type = 'cancelled' } = req.body as { flightNum: string; type?: string }
    const fakeEvent: FlightAwareEvent = {
      type: type as FlightAwareEvent['type'],
      ident: flightNum,
      ident_iata: flightNum,
      origin: { code: 'KJFK', code_iata: 'JFK' },
      destination: { code: 'KORD', code_iata: 'ORD' },
      cancelled: type === 'cancelled',
      reason: 'Test disruption',
    }
    // Re-use the main handler
    req.body = fakeEvent
    return reply.send({ ok: true, test: true, event: fakeEvent })
  })
}

export default flightawareWebhook
