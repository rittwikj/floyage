const apiUrl = process.env.FLOYAGE_API_URL ?? 'http://localhost:30081'
const webUrl = process.env.FLOYAGE_WEB_URL ?? 'http://localhost:30080'
const temporalUrl = process.env.TEMPORAL_UI_URL ?? 'http://localhost:30088'

async function request(name, url, options = {}) {
  const response = await fetch(url, options)
  const text = await response.text()
  let body = text
  try {
    body = JSON.parse(text)
  } catch {
    // Some UI routes intentionally return HTML.
  }
  if (!response.ok) {
    throw new Error(`${name} failed (${response.status}): ${text.slice(0, 300)}`)
  }
  console.log(`✓ ${name}`)
  return body
}

const jsonHeaders = { 'content-type': 'application/json' }

await request('API liveness', `${apiUrl}/health`)
await request('API database readiness', `${apiUrl}/ready`)

const descriptor = await request('agent architecture descriptor', `${apiUrl}/api/agent`)
if (!String(descriptor.architecture).includes('observe-decide-act')) {
  throw new Error('Agent descriptor does not expose the durable agent loop')
}

const demo = await request('bounded recovery agent demo', `${apiUrl}/api/agent/demo`, {
  method: 'POST',
  headers: jsonHeaders,
  body: JSON.stringify({}),
})
if (!demo.ok || !['completed', 'partial'].includes(demo.result?.status)) {
  throw new Error(`Recovery agent returned an unexpected status: ${demo.result?.status}`)
}

const nlp = await request('natural-language trip parser', `${apiUrl}/api/nlp-search`, {
  method: 'POST',
  headers: jsonHeaders,
  body: JSON.stringify({ query: 'Fly two people from JFK to LHR tomorrow in business under $2500' }),
})
if (!nlp.ok || nlp.params?.origin !== 'JFK' || nlp.params?.destination !== 'LHR') {
  throw new Error(`NLP parser did not extract the route: ${JSON.stringify(nlp)}`)
}

await request('database seed', `${apiUrl}/api/dashboard/seed`, {
  method: 'POST',
  headers: jsonHeaders,
  body: JSON.stringify({ clerkId: 'mock-clerk-id' }),
})

const webhook = await request('disruption ingestion', `${apiUrl}/webhooks/flightaware`, {
  method: 'POST',
  headers: jsonHeaders,
  body: JSON.stringify({
    type: 'cancelled',
    ident: 'AA100',
    ident_iata: 'AA100',
    origin: { code: 'KJFK', code_iata: 'JFK' },
    destination: { code: 'EGLL', code_iata: 'LHR' },
    cancelled: true,
    reason: 'kind end-to-end verification',
  }),
})
if (webhook.matched !== 1 || webhook.processed !== 1) {
  throw new Error(`Webhook did not start one workflow: ${JSON.stringify(webhook)}`)
}

let workflowRun
for (let attempt = 0; attempt < 30; attempt += 1) {
  const runs = await request('recovery workflow state', `${apiUrl}/api/dashboard/recoveries?clerkId=mock-clerk-id`)
  workflowRun = runs.find((run) => run.temporalWorkflowId)
  if (workflowRun && ['completed', 'partial', 'failed'].includes(workflowRun.status)) break
  await new Promise((resolve) => setTimeout(resolve, 2000))
}
if (!workflowRun?.temporalWorkflowId || !['completed', 'partial'].includes(workflowRun.status)) {
  throw new Error(`Temporal recovery did not complete successfully: ${JSON.stringify(workflowRun)}`)
}
console.log(`✓ Temporal workflow ${workflowRun.temporalWorkflowId} completed as ${workflowRun.status}`)

await request('public agent UI', `${webUrl}/agent`)
await request('Temporal UI', temporalUrl)

console.log('\nFloyage kind smoke test passed.')
