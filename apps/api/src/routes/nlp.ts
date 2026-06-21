import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import type { NlpSearchParams } from '@floyage/types'

const SearchBodySchema = z.object({
  query: z.string().min(3).max(500),
})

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
      return reply.send({ ok: true, params, query })
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err)
      app.log.warn({ err }, 'NLP parse failed — returning raw text')
      return reply.status(422).send({ ok: false, error: 'Could not parse query', raw: errMsg })
    }
  })
}

export default nlpRoutes
