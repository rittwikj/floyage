import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import type { NlpSearchParams } from '@floyage/types'

const SearchBodySchema = z.object({
  query: z.string().min(3).max(500),
})

function addDays(date: Date, days: number): string {
  const copy = new Date(date)
  copy.setUTCDate(copy.getUTCDate() + days)
  return copy.toISOString().slice(0, 10)
}

function fallbackParse(query: string, today: string): NlpSearchParams {
  const routeMatch = query.match(/\bfrom\s+([a-z]{3})\s+(?:to|→|-)\s+([a-z]{3})\b/i)
  const airports = query.match(/\b[A-Z]{3}\b/g) ?? []
  const passengerMatch = query.match(/(\d+)\s*(?:people|passengers|travelers|adults)/i)
  const passengerWords: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
  }
  const passengerWordMatch = query.match(/\b(one|two|three|four|five|six|seven|eight|nine)\s+(?:people|passengers|travelers|adults)\b/i)
  const budgetMatch = query.match(/(?:under|max(?:imum)?|budget)\s*\$?([\d,]+)/i)
  const base = new Date(`${today}T00:00:00Z`)
  let departDate = addDays(base, 7)
  if (/\btomorrow\b/i.test(query)) departDate = addDays(base, 1)
  else if (/\btoday\b/i.test(query)) departDate = today
  else {
    const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
    const weekday = weekdays.findIndex((day) => new RegExp(`\\b${day}\\b`, 'i').test(query))
    if (weekday >= 0) {
      let delta = (weekday - base.getUTCDay() + 7) % 7
      if (delta === 0) delta = 7
      if (/\bnext\b/i.test(query)) delta += 7
      departDate = addDays(base, delta)
    }
  }

  const cabinClass: NlpSearchParams['cabinClass'] = /\bfirst\b/i.test(query)
    ? 'first'
    : /premium\s*economy/i.test(query)
      ? 'premium_economy'
      : /\bbusiness\b/i.test(query)
        ? 'business'
        : 'economy'

  const seatPref: NlpSearchParams['seatPref'] = /\bwindow\b/i.test(query)
    ? 'window'
    : /\baisle\b/i.test(query)
      ? 'aisle'
      : /\bmiddle\b/i.test(query)
        ? 'middle'
        : null

  return {
    origin: (routeMatch?.[1] ?? airports[0] ?? '').toUpperCase(),
    destination: (routeMatch?.[2] ?? airports[1] ?? '').toUpperCase(),
    departDate,
    returnDate: null,
    passengers: passengerMatch
      ? Number.parseInt(passengerMatch[1], 10)
      : passengerWordMatch
        ? passengerWords[passengerWordMatch[1].toLowerCase()]
        : 1,
    cabinClass,
    maxBudget: budgetMatch ? Number.parseInt(budgetMatch[1].replaceAll(',', ''), 10) : null,
    seatPref,
    addHotel: /\bhotel\b/i.test(query),
    addCar: /\bcar\b|\brental\b/i.test(query),
  }
}

const nlpRoutes: FastifyPluginAsync = async (app) => {
  app.post('/nlp-search', async (req, reply) => {
    const { query } = SearchBodySchema.parse(req.body)

    const today = new Date().toISOString().split('T')[0]
    const ollamaUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434'
    const ollamaModel = process.env.OLLAMA_MODEL ?? 'gemma4:12b'

    try {
      const response = await fetch(`${ollamaUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: ollamaModel,
          messages: [
            {
              role: 'system',
              content: `You are a travel search parser. Extract structured flight search parameters from natural language.
Return ONLY valid JSON with no markdown, no backticks, no explanation.
Today is ${today}. Compute actual dates when relative terms like "Friday" or "next week" are used.
If a value is unknown or not mentioned, use null.`,
            },
            {
              role: 'user',
              content: `Parse this travel request into JSON:
{
  "origin": "IATA code or null",
  "destination": "IATA code or null",
  "departDate": "YYYY-MM-DD or null",
  "returnDate": "YYYY-MM-DD or null",
  "passengers": number,
  "cabinClass": "economy|premium_economy|business|first",
  "maxBudget": number or null,
  "seatPref": "window|aisle|middle|null",
  "addHotel": boolean,
  "addCar": boolean
}

Request: "${query}"`,
            },
          ],
          stream: false,
          format: 'json',
        }),
      })

      if (!response.ok) {
        throw new Error(`Ollama responded with status: ${response.status}`)
      }

      const data = (await response.json()) as { message: { content: string } }
      const raw = data.message.content.trim()

      const params = JSON.parse(raw) as NlpSearchParams
      return reply.send({ ok: true, mode: 'ollama', params, query })
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err)
      if (process.env.NLP_FALLBACK_ENABLED !== 'false') {
        app.log.warn({ err }, 'NLP provider unavailable — using deterministic parser')
        return reply.send({ ok: true, mode: 'fallback', params: fallbackParse(query, today), query })
      }
      app.log.warn({ err }, 'NLP parse failed')
      return reply.status(422).send({ ok: false, error: 'Could not parse query', raw: errMsg })
    }
  })
}

export default nlpRoutes
