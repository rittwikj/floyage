# Floyage

Trip disruption recovery platform. Detects flight cancellations and automatically handles rebooking, hotel/car updates, contact notifications, EU261 claims, and card insurance claims.

For the complete component reference, data model, API catalog, agent design, deployment topology, security boundaries, and Mermaid architecture diagrams, see [docs/system_design.md](docs/system_design.md).

## Architecture

```
floyage/
├── apps/
│   ├── web/        Next.js 14 frontend          localhost:3000
│   ├── api/        Fastify REST API              localhost:3001
│   └── worker/     Temporal workflow worker
└── packages/
    ├── agent/      Shared planner, tool contracts, memory + guardrails
    ├── db/         Prisma schema + PostgreSQL client
    ├── types/      Shared TypeScript types
    └── eu261/      EU261 eligibility engine (core IP moat)
```

## Quick start

### Prerequisites
- Node.js 20+ (`node --version`)
- Docker Desktop

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/floyage.git
cd floyage
npm install
```

### 2. Copy environment files and add your API keys

```bash
cp apps/api/.env.example     apps/api/.env
cp apps/worker/.env.example  apps/worker/.env
cp apps/web/.env.example     apps/web/.env.local
cp packages/db/.env.example  packages/db/.env
```

Edit each `.env` file and fill in your API keys (see API Keys section below).

### 3. Start local services (Postgres + Temporal)

```bash
docker compose up -d
```

### 4. Push database schema

```bash
npm run db:push
```

### 5. Start everything

```bash
npm run dev
```

| Service | URL |
|---------|-----|
| Frontend | http://localhost:3000 |
| API | http://localhost:3001/health |
| Temporal UI | http://localhost:8080 |
| Agent console | http://localhost:3000/agent |
| Prisma Studio | `npm run db:studio` → http://localhost:5555 |

### 6. Verify all services are connected

```bash
npm run smoke-test
```

You should see ✅ for each service. Fix any ❌ before building further.

## Run the complete stack in kind

The repository includes production-shaped container images, Kubernetes probes, resource limits, database initialization, and a repeatable end-to-end verification path for a local [kind](https://kind.sigs.k8s.io/) cluster.

Prerequisites: Docker Desktop, `kubectl`, and `kind`.

```bash
# Creates the cluster, builds and loads all images, deploys every core service,
# waits for readiness, and runs the end-to-end smoke test.
npm run kind:deploy
```

| Service | kind URL |
|---|---|
| Web and agent console | http://localhost:30080/agent |
| API health | http://localhost:30081/health |
| API readiness | http://localhost:30081/ready |
| Temporal UI | http://localhost:30088 |

Useful lifecycle commands:

```bash
npm run kind:build                 # rebuild three application images
npm run kind:deploy -- --skip-build # reuse existing images
npm run kind:smoke                 # rerun all integration checks
npm run kind:delete                # remove the local cluster
```

The deploy script reads existing ignored API and web environment files, creates a Kubernetes Secret without checking credentials into Git, and always replaces `DATABASE_URL` with the in-cluster PostgreSQL address. The default stack uses deterministic NLP fallback when Ollama is absent. `deploy/k8s/optional/ollama.yaml` is supplied for resource-rich clusters.

---

## API Keys required

Sign up for each (all have free tiers):

| Service | URL | Env var | Free tier |
|---------|-----|---------|-----------|
| Clerk | https://clerk.com | `CLERK_SECRET_KEY` | ✅ 10K MAU |
| FlightAware | https://flightaware.com/aeroapi | `FLIGHTAWARE_API_KEY` | ✅ Sandbox |
| Duffel | https://app.duffel.com | `DUFFEL_API_KEY` | ✅ Dev sandbox |
| Anthropic | https://console.anthropic.com | `ANTHROPIC_API_KEY` | ✅ Pay per use |
| Google Maps | https://console.cloud.google.com | `GOOGLE_MAPS_KEY` | ✅ $200 credit/mo |
| Twilio | https://twilio.com/console | `TWILIO_SID` + `TWILIO_TOKEN` | ✅ Trial |
| Stripe | https://dashboard.stripe.com | `STRIPE_SECRET_KEY` | ✅ Test mode |
| Pusher | https://pusher.com | `PUSHER_APP_ID` etc. | ✅ Free tier |
| SendGrid | https://app.sendgrid.com | `SENDGRID_API_KEY` | ✅ 100/day |

---

## Tech stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, Tailwind CSS, Clerk auth, Zustand |
| API | Fastify, TypeScript, Zod validation |
| Worker | Temporal.io (durable workflows) |
| Database | PostgreSQL via Prisma ORM |
| Real-time | Pusher WebSockets |
| Monorepo | Turborepo |

## Agentic recovery architecture

Recovery is implemented as a durable observe-decide-act loop rather than a fixed step sequence:

1. The planner reads the disruption, itinerary, traveler permissions, and prior tool observations.
2. It selects exactly one next tool and records the reason.
3. Temporal executes that tool as a retryable activity and persists its observation in workflow history and `RecoveryStep`.
4. The planner replans from the new state until the goal is complete, approval is required, or the 14-turn safety budget is exhausted.

The local `PolicyRecoveryPlanner` is deterministic and works without a paid model key. `RecoveryPlanner` is an interface, so a model-backed planner can be added without changing the durable workflow or tool layer. Side effects are permission-gated, repeated tool calls are blocked, and claim filing depends on an eligibility observation.

Run the live, key-free scenario at `/agent`, or call it directly:

```bash
curl -X POST http://localhost:3001/api/agent/demo \
  -H 'content-type: application/json' \
  -d '{"autoRecover":true}'
```

---

## Development workflow

```bash
# Create a feature branch
git checkout -b feat/flightaware-webhook

# Make changes, then commit
git add .
git commit -m "feat: add FlightAware webhook handler"
git push origin feat/flightaware-webhook

# Open a PR on GitHub → merge to main
```

### What to build next (in order)

1. `apps/api/src/routes/webhooks/flightaware.ts` — already scaffolded, needs Temporal client wired
2. `apps/worker/src/activities/rebookFlight.ts` — replace stub with real Duffel API call
3. `apps/worker/src/activities/notifyContacts.ts` — replace stub with Twilio SMS
4. `apps/worker/src/activities/fileEU261.ts` — use the `@floyage/eu261` package
5. `apps/web/src/app/recovery/page.tsx` — connect to real API + Pusher real-time

---

## Project structure detail

```
apps/api/src/
├── index.ts                    API server entry point
├── routes/
│   ├── webhooks/
│   │   └── flightaware.ts      FlightAware IROP webhook handler ← START HERE
│   ├── nlp.ts                  NLP search (Claude API)
│   └── billing.ts              Stripe subscriptions + BIN detection
├── temporal/
│   └── client.ts               Temporal workflow trigger
└── lib/
    └── smoke-test.ts           Service connectivity check

apps/worker/src/
├── workflows/
│   └── recovery.ts             6-step recovery orchestration (Temporal)
└── activities/
    ├── rebookFlight.ts         ← Implement with Duffel
    ├── updateCarRental.ts      ← Implement with Trawex
    ├── notifyHotel.ts          ← Implement with Amadeus
    ├── notifyContacts.ts       ← Implement with Twilio
    ├── fileEU261.ts            ← Use @floyage/eu261 package
    └── fileCardClaim.ts        ← Use BIN database

packages/eu261/src/
├── index.ts                    EU261/UK261 eligibility assessment
├── airports.ts                 EU/UK airport + carrier codes
└── distance.ts                 Haversine distance calculation
```
