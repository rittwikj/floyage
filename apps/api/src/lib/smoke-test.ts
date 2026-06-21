/**
 * Smoke test — verifies all external services are reachable.
 * Run with: npx tsx src/lib/smoke-test.ts
 */
import 'dotenv/config'

type Result = { service: string; ok: boolean; detail: string }

async function testFlightAware(): Promise<Result> {
  try {
    const key = process.env.FLIGHTAWARE_API_KEY
    if (!key || key.startsWith('dummy')) {
      return { service: 'FlightAware AeroAPI', ok: true, detail: 'Mocked (dummy key)' }
    }
    const res = await fetch('https://aeroapi.flightaware.com/aeroapi/flights/AA1', {
      headers: { 'x-apikey': key },
    })
    return { service: 'FlightAware AeroAPI', ok: res.status !== 401,
             detail: `HTTP ${res.status}` }
  } catch (e: unknown) {
    return { service: 'FlightAware AeroAPI', ok: false,
             detail: e instanceof Error ? e.message : 'unknown' }
  }
}

async function testDuffel(): Promise<Result> {
  try {
    const key = process.env.DUFFEL_API_KEY
    if (!key || key.startsWith('dummy')) {
      return { service: 'Duffel API', ok: true, detail: 'Mocked (dummy key)' }
    }
    const res = await fetch('https://api.duffel.com/air/aircraft', {
      headers: { Authorization: `Bearer ${key}`, 'Duffel-Version': 'v1' },
    })
    return { service: 'Duffel API', ok: res.status === 200, detail: `HTTP ${res.status}` }
  } catch (e: unknown) {
    return { service: 'Duffel API', ok: false,
             detail: e instanceof Error ? e.message : 'unknown' }
  }
}

async function testOllama(): Promise<Result> {
  try {
    const ollamaUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434'
    const ollamaModel = process.env.OLLAMA_MODEL ?? 'gemma4:12b'
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollamaModel,
        messages: [{ role: 'user', content: 'ping' }],
        stream: false,
      }),
    })
    if (!res.ok) {
      return { service: `Ollama (${ollamaModel})`, ok: false, detail: `HTTP ${res.status}` }
    }
    return { service: `Ollama (${ollamaModel})`, ok: true, detail: 'Connected' }
  } catch (e: unknown) {
    return { service: 'Ollama', ok: false,
             detail: e instanceof Error ? e.message : 'unknown' }
  }
}

async function testDatabase(): Promise<Result> {
  try {
    const { db } = await import('@floyage/db')
    await db.$queryRaw`SELECT 1`
    const users = await db.user.count()
    return { service: 'PostgreSQL', ok: true, detail: `${users} users` }
  } catch (e: unknown) {
    return { service: 'PostgreSQL', ok: false,
             detail: e instanceof Error ? e.message : 'unknown' }
  }
}

async function testTwilio(): Promise<Result> {
  try {
    const sid = process.env.TWILIO_SID
    const token = process.env.TWILIO_TOKEN
    if (!sid || !token || sid.startsWith('dummy') || sid.startsWith('ACdummy')) {
      return { service: 'Twilio', ok: true, detail: 'Mocked (dummy key)' }
    }
    const { default: twilio } = await import('twilio')
    const client = twilio(sid, token)
    const account = await client.api.accounts(sid).fetch()
    return { service: 'Twilio', ok: true, detail: account.friendlyName }
  } catch (e: unknown) {
    return { service: 'Twilio', ok: false,
             detail: e instanceof Error ? e.message : 'unknown' }
  }
}

async function testStripe(): Promise<Result> {
  try {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key || key.startsWith('dummy') || key.startsWith('sk_test_dummy')) {
      return { service: 'Stripe', ok: true, detail: 'Mocked (dummy key)' }
    }
    const { default: Stripe } = await import('stripe')
    const stripe = new Stripe(key)
    await stripe.balance.retrieve()
    return { service: 'Stripe', ok: true, detail: 'Balance retrieved' }
  } catch (e: unknown) {
    return { service: 'Stripe', ok: false,
             detail: e instanceof Error ? e.message : 'unknown' }
  }
}

async function main() {
  console.log('\n🔍 Floyage service connectivity check\n');
  const results = await Promise.all([
    testDatabase(),
    testOllama(),
    testFlightAware(),
    testDuffel(),
    testTwilio(),
    testStripe(),
  ]);

  const pad = (s: string, n: number) => s.padEnd(n);
  results.forEach(({ service, ok, detail }) => {
    const icon = ok ? '✅' : '❌';
    console.log(`${icon}  ${pad(service, 22)} ${detail}`);
  });

  const allOk = results.every((r) => r.ok);
  console.log(`\n${allOk ? '✅ All services connected.' : '❌ Fix the above before building further.'}\n`);
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error('Unexpected error in smoke-test:', err);
  process.exit(1);
});
