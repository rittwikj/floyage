import type { FastifyPluginAsync } from 'fastify'
import Stripe from 'stripe'
import { db } from '@floyage/db'
import { z } from 'zod'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export const PLANS = {
  consumer:   { priceId: process.env.STRIPE_PRICE_CONSUMER ?? '',   name: 'Consumer' },
  team:       { priceId: process.env.STRIPE_PRICE_TEAM    ?? '',   name: 'Team' },
  enterprise: { priceId: process.env.STRIPE_PRICE_ENTERPRISE ?? '', name: 'Enterprise' },
} as const

const billingRoutes: FastifyPluginAsync = async (app) => {
  // Create checkout session
  app.post('/billing/subscribe', async (req, reply) => {
    const { plan, userId } = z.object({
      plan: z.enum(['consumer', 'team', 'enterprise']),
      userId: z.string(),
    }).parse(req.body)

    const user = await db.user.findUnique({ where: { id: userId } })
    if (!user) return reply.status(404).send({ error: 'User not found' })

    const session = await stripe.checkout.sessions.create({
      customer_email: user.email,
      mode: 'subscription',
      line_items: [{ price: PLANS[plan].priceId, quantity: 1 }],
      success_url: `${process.env.WEB_URL}/dashboard?subscribed=true`,
      cancel_url: `${process.env.WEB_URL}/pricing`,
      metadata: { userId },
    })

    return reply.send({ url: session.url })
  })

  // Stripe webhook — keep subscription status in sync
  app.post('/billing/webhook', async (req, reply) => {
    const sig = req.headers['stripe-signature'] as string
    let event: Stripe.Event

    try {
      event = stripe.webhooks.constructEvent(
        (req as any).rawBody as Buffer,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET!
      )
    } catch {
      return reply.status(400).send({ error: 'Invalid signature' })
    }

    if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.created'
    ) {
      const sub = event.data.object as Stripe.Subscription
      const userId = sub.metadata?.userId
      if (userId) {
        await db.subscription.upsert({
          where: { userId },
          create: {
            userId,
            stripeCustomerId: sub.customer as string,
            stripePriceId: sub.items.data[0].price.id,
            plan: sub.items.data[0].price.nickname ?? 'consumer',
            status: sub.status,
            currentPeriodEnd: new Date(sub.current_period_end * 1000),
          },
          update: {
            status: sub.status,
            currentPeriodEnd: new Date(sub.current_period_end * 1000),
            cancelAtPeriodEnd: sub.cancel_at_period_end,
          },
        })
      }
    }

    return reply.send({ received: true })
  })

  // BIN lookup for card benefit detection
  app.post('/cards/detect-benefits', async (req, reply) => {
    const { bin } = z.object({ bin: z.string().length(6) }).parse(req.body)

    // Check all prefix lengths (4, 5, 6 digits)
    const benefit = await db.binBenefit.findFirst({
      where: {
        binPrefix: {
          in: [bin.slice(0, 4), bin.slice(0, 5), bin.slice(0, 6)],
        },
      },
      orderBy: { binPrefix: 'desc' }, // prefer longer/more specific match
    })

    return reply.send({
      found: !!benefit,
      cardName: benefit?.cardName ?? null,
      issuer: benefit?.issuer ?? null,
      network: benefit?.network ?? null,
      tripDelayDailyUsd: benefit?.tripDelayDailyUsd ?? 0,
      tripCancelMaxUsd: benefit?.tripCancelMaxUsd ?? 0,
      baggageDelayUsd: benefit?.baggageDelayUsd ?? 0,
      tripDelayHours: benefit?.tripDelayHours ?? 6,
      autoFileEligible: benefit?.autoFileEligible ?? false,
    })
  })
}

export default billingRoutes
