# Floyage System Architecture

> Implementation reference for the Floyage trip-disruption recovery platform.
>
> This document describes the code as it exists today. Sections labeled **implemented**, **demo**, or **stub** deliberately distinguish working behavior from planned provider integrations.

## Table of contents

1. [System purpose](#1-system-purpose)
2. [Architecture principles](#2-architecture-principles)
3. [System context](#3-system-context)
4. [Container architecture](#4-container-architecture)
5. [Repository and component inventory](#5-repository-and-component-inventory)
6. [Agent runtime](#6-agent-runtime)
7. [End-to-end disruption recovery](#7-end-to-end-disruption-recovery)
8. [API reference](#8-api-reference)
9. [Web application](#9-web-application)
10. [Temporal worker and activities](#10-temporal-worker-and-activities)
11. [Data architecture](#11-data-architecture)
12. [EU261 and UK261 engine](#12-eu261-and-uk261-engine)
13. [Authentication, authorization, and safety](#13-authentication-authorization-and-safety)
14. [Failure handling and durability](#14-failure-handling-and-durability)
15. [Deployment topology](#15-deployment-topology)
16. [Configuration](#16-configuration)
17. [Observability](#17-observability)
18. [Testing and validation](#18-testing-and-validation)
19. [Known limitations](#19-known-limitations)
20. [Production evolution](#20-production-evolution)

---

## 1. System purpose

Floyage detects material flight disruptions and coordinates recovery actions on behalf of a traveler. A recovery may include:

- finding and ranking replacement flights;
- rebooking when the traveler has granted authority;
- adjusting connected hotel and car reservations;
- notifying opted-in contacts;
- assessing EU261 or UK261 compensation eligibility;
- filing eligible regulatory and card-benefit claims;
- exposing the complete execution trace in a traveler-facing operations console.

The central architectural property is that recovery is **agentic and durable**. The system does not execute a fixed list of six steps. It repeatedly observes the current state, chooses one contextually relevant tool, records the result, and replans until it reaches a terminal condition.

### Current implementation status

| Capability | Status | Notes |
|---|---|---|
| Agent planner and bounded execution loop | Implemented | Shared `@floyage/agent` package |
| Durable orchestration | Implemented | Temporal workflow and retryable activities |
| Agent console and trace visualization | Implemented | Public `/agent` route |
| Local safe agent scenario | Implemented | `POST /api/agent/demo` |
| FlightAware-style webhook intake | Implemented | Matching, persistence, and workflow start |
| EU261/UK261 assessment | Implemented | Deterministic rules engine |
| Dashboard, claims, simulator, NLP UI | Implemented with mock/demo data | Dashboard polls REST endpoints |
| Natural-language parsing | Implemented | Ollama when available; deterministic parser fallback otherwise |
| kind deployment and verification | Implemented | Complete core stack, health probes, migrations, and E2E smoke test |
| Stripe subscription and BIN benefit routes | Partially implemented | Requires provider configuration and webhook raw-body support |
| Duffel, hotel, car, contact, and claim provider calls | Stub | Activity boundaries and persistence exist; provider calls do not |
| Pusher real-time delivery | Helper only | Dashboard currently polls every four seconds |

---

## 2. Architecture principles

1. **Durable control plane.** Temporal owns long-running recovery state, retries, and replay.
2. **Pure planning, effectful tools.** The planner is deterministic; external actions run only in Temporal activities.
3. **One action per turn.** Every agent turn produces one decision, one tool invocation, and one observation.
4. **Traveler authority is data.** Booking and filing permissions are loaded into agent context and enforced before side effects.
5. **Bounded autonomy.** A 14-turn budget and duplicate-tool guard prevent runaway behavior.
6. **Eligibility before filing.** EU261 filing depends on a successful eligibility observation.
7. **Shared contracts.** Domain types and agent contracts live in workspace packages rather than being duplicated across apps.
8. **Honest local operation.** The demo path uses deterministic sandbox tools and works without paid provider credentials.

---

## 3. System context

```mermaid
flowchart LR
    Traveler[Traveler]
    Operator[Operations user]
    FlightAware[Flight status provider]
    Clerk[Clerk identity]
    Stripe[Stripe]
    Ollama[Ollama and Gemma]
    Providers[Travel and messaging providers]

    subgraph Floyage[Floyage platform]
        Web[Web experience]
        Recovery[Agentic recovery system]
        Claims[Claims and benefit services]
    end

    Traveler -->|review, authorize, monitor| Web
    Operator -->|simulate and inspect| Web
    Web --> Recovery
    Web --> Claims
    Clerk <-->|identity session| Web
    FlightAware -->|disruption webhook| Recovery
    Recovery -->|search, book, notify| Providers
    Claims <-->|subscription events| Stripe
    Web -->|natural-language query| Ollama
```

### Actors

| Actor | Responsibility |
|---|---|
| Traveler | Owns bookings, preferences, contacts, cards, and recovery authority |
| Operations user | Reviews recoveries and can trigger local simulation tools |
| Flight-status provider | Supplies cancellation, delay, and diversion events |
| Identity provider | Authenticates protected dashboard users |
| Travel providers | Search and book replacement inventory or update linked reservations |
| Claims providers | Accept regulatory, insurance, or card-benefit claims |

---

## 4. Container architecture

```mermaid
flowchart TB
    Browser[Browser]

    subgraph WebTier[Web tier]
        Next["Next.js application<br/>ports 3000 or 3002"]
    end

    subgraph ServiceTier[Service tier]
        API["Fastify API<br/>port 3001"]
        Worker["Temporal worker<br/>floyage-recovery queue"]
    end

    subgraph SharedCode[Shared workspace packages]
        AgentPkg["@floyage/agent"]
        TypesPkg["@floyage/types"]
        EU261Pkg["@floyage/eu261"]
        DBPkg["@floyage/db"]
    end

    subgraph Infrastructure[Local infrastructure]
        Postgres[("PostgreSQL<br/>port 5432")]
        Temporal["Temporal server<br/>port 7233"]
        TemporalUI["Temporal UI<br/>port 8080"]
    end

    subgraph OptionalServices[Optional integrations]
        Clerk[Clerk]
        Ollama["Ollama<br/>port 11434"]
        Stripe[Stripe]
        External[Travel and messaging APIs]
    end

    Browser --> Next
    Next -->|REST and JSON| API
    Next --> Clerk
    API --> DBPkg --> Postgres
    API -->|start workflow| Temporal
    API --> Ollama
    API --> Stripe
    Temporal -->|workflow and activity tasks| Worker
    Worker --> AgentPkg
    Worker --> EU261Pkg
    Worker --> DBPkg
    Worker --> External
    API --> AgentPkg
    API --> TypesPkg
    TemporalUI --> Temporal
```

### Dependency direction

```mermaid
flowchart LR
    Web["apps/web"] --> Types["packages/types"]
    API["apps/api"] --> Agent["packages/agent"]
    API --> Types
    API --> EU261[packages/eu261]
    API --> DB[packages/db]
    Worker["apps/worker"] --> Agent
    Worker --> Types
    Worker --> EU261
    Worker --> DB
    EU261 --> Types
    DB --> Prisma["@prisma/client"]
```

Applications may depend on packages; packages do not depend on applications. The agent package is provider-neutral and has no database or Temporal dependency.

---

## 5. Repository and component inventory

```text
floyage/
├── apps/
│   ├── web/                 Next.js user and operator interfaces
│   ├── api/                 Fastify REST API and webhook ingress
│   └── worker/              Temporal workflows and activities
├── packages/
│   ├── agent/               Planner, loop, memory, trace, demo tools
│   ├── db/                  Prisma client and PostgreSQL schema
│   ├── eu261/               EU261/UK261 eligibility engine
│   └── types/               Shared domain contracts
├── docs/                    Architecture and product screenshots
├── docker-compose.yml       PostgreSQL and Temporal infrastructure
├── turbo.json               Monorepo task graph
└── package.json             Workspace scripts and dependencies
```

### 5.1 `apps/web`

| Component | Responsibility |
|---|---|
| `src/app/page.tsx` | Public landing page and entry links |
| `src/app/agent/page.tsx` | Professional agent console, policy toggle, live trace, demo execution |
| `src/app/dashboard/page.tsx` | Recovery, claims, NLP search, metrics, and disruption simulator tabs |
| `src/app/sign-in/...` | Clerk sign-in surface |
| `src/app/sign-up/...` | Clerk registration surface |
| `src/app/layout.tsx` | Global HTML metadata and stylesheet boundary |
| `src/middleware.ts` | Public-route matching and Clerk protection for remaining routes |
| `src/lib/api.ts` | Generic credentialed REST helpers |
| `src/stores/recovery.ts` | Zustand recovery-run state and step updates |

### 5.2 `apps/api`

| Component | Responsibility |
|---|---|
| `src/index.ts` | Fastify bootstrap, CORS, Helmet, health route, route registration |
| `src/routes/agent.ts` | Agent metadata and local safe demo execution |
| `src/routes/webhooks/flightaware.ts` | Disruption filtering, booking match, run creation, Temporal trigger |
| `src/routes/dashboard.ts` | Metrics, recoveries, claims, and local seed data |
| `src/routes/nlp.ts` | Natural-language parsing through Ollama chat completion |
| `src/routes/billing.ts` | Stripe checkout/webhook and BIN-benefit lookup |
| `src/temporal/client.ts` | Lazy Temporal client and workflow start helper |
| `src/lib/pusher.ts` | Optional Pusher client constructor and recovery update publisher |
| `src/lib/smoke-test.ts` | Connectivity checks for API, database, Temporal, and Ollama |

### 5.3 `apps/worker`

| Component | Responsibility |
|---|---|
| `src/index.ts` | Worker process, workflow bundle, activity registration, task-queue polling |
| `src/workflows/recovery.ts` | Durable agent loop hosted by Temporal |
| `src/activities/agent.ts` | Context loading, generic tool dispatch, step persistence, run completion |
| `src/activities/rebookFlight.ts` | Rebooking activity boundary; provider call is currently stubbed |
| `src/activities/updateCarRental.ts` | Car update boundary; currently stubbed |
| `src/activities/notifyHotel.ts` | Hotel notification boundary; currently stubbed |
| `src/activities/notifyContacts.ts` | Contact notification boundary; currently stubbed |
| `src/activities/fileEU261.ts` | Regulatory claim filing boundary; currently stubbed |
| `src/activities/fileCardClaim.ts` | Card claim filing boundary; currently stubbed |

### 5.4 Shared packages

| Package | Public responsibility |
|---|---|
| `@floyage/agent` | Agent context, state, decisions, observations, trace, planner interface, policy planner, execution loop, demo executor |
| `@floyage/db` | Singleton Prisma client and generated model exports |
| `@floyage/eu261` | Jurisdiction, extraordinary-circumstance, distance, and compensation logic |
| `@floyage/types` | Booking, disruption, recovery, claim, preference, contact, search, and webhook contracts |

---

## 6. Agent runtime

### 6.1 Core contracts

```mermaid
classDiagram
    class RecoveryAgentContext {
        disruptionId
        bookingId
        userId
        flightNum
        origin
        destination
        disruptionType
        delayMinutes
        autoRecover
        autoFileEU261
        autoFileCardClaim
        hasHotel
        hasCarRental
        contactsCount
    }

    class AgentState {
        goal
        context
        observations[]
        trace[]
        turn
    }

    class AgentDecision {
        type: act or complete
        tool
        reason
        input
        status
    }

    class AgentObservation {
        tool
        ok
        summary
        data
    }

    class RecoveryPlanner {
        decide(state) AgentDecision
    }

    AgentState *-- RecoveryAgentContext
    AgentState *-- AgentObservation
    RecoveryPlanner --> AgentState
    RecoveryPlanner --> AgentDecision
```

### 6.2 Observe-decide-act loop

```mermaid
stateDiagram-v2
    [*] --> Initialize
    Initialize --> Decide
    Decide --> Complete: planner returns complete
    Decide --> DuplicateGuard: planner selects tool
    DuplicateGuard --> Failed: tool already observed
    DuplicateGuard --> Act: first use of tool
    Act --> Observe: success or caught error
    Observe --> BudgetCheck
    BudgetCheck --> Decide: turns remain
    BudgetCheck --> Failed: 14-turn budget exhausted
    Complete --> [*]
    Failed --> [*]
```

For every action turn, the runtime emits:

1. `thought` — the planner's reason;
2. `action` — the tool name and input;
3. `observation` — success/failure summary and structured data.

Terminal events are `complete` or `guardrail`. The returned `AgentRunResult` contains status, summary, turn count, tools used, observations, and the full trace.

### 6.3 Policy planner decision tree

```mermaid
flowchart TD
    Start([Start]) --> Inspect{"Trip inspected?"}
    Inspect -- No --> InspectTool[inspect_trip]
    Inspect -- Yes --> RebookNeed{"Cancelled, diverted, or delay at least 120 min?"}

    RebookNeed -- Yes --> Searched{"Alternatives searched?"}
    Searched -- No --> Search[search_alternative_flights]
    Searched -- Failed --> Partial([Partial and human escalation])
    Searched -- Success --> Ranked{"Alternatives ranked?"}
    Ranked -- No --> Rank[rank_alternatives]
    Ranked -- Yes --> Authority{"autoRecover?"}
    Authority -- No --> Approval([Needs approval])
    Authority -- Yes --> Booked{"Rebooked?"}
    Booked -- No --> Book[rebook_flight]
    Booked -- Yes --> Connections

    RebookNeed -- No --> Connections{"Linked services remain?"}
    Connections -->|Car| Car[update_car_rental]
    Connections -->|Hotel| Hotel[notify_hotel]
    Connections -->|Contacts| Contacts[notify_contacts]
    Connections -->|None| Assessed{"EU261 assessed?"}
    Assessed -- No --> Assess[assess_eu261]
    Assessed -- Eligible and authorized --> FileEU[file_eu261]
    Assessed -- Ineligible or not authorized --> Card{"Card auto-file enabled?"}
    Card -- Yes --> FileCard[file_card_claim]
    Card -- No --> Done([Complete or partial])
    FileEU --> Card
    FileCard --> Done
```

### 6.4 Tool catalog

| Tool | Reads | Side effect | Selection rule |
|---|---|---|---|
| `inspect_trip` | itinerary and policy context | None | Always first |
| `search_alternative_flights` | disruption and itinerary | Provider query | Material disruption only |
| `rank_alternatives` | search observation | None | Successful search only |
| `rebook_flight` | ranked winner and authority | Ticket change | Ranked option plus `autoRecover` |
| `update_car_rental` | recovered itinerary | Reservation change | Linked car and ready itinerary |
| `notify_hotel` | recovered itinerary | Hotel notification | Linked hotel and ready itinerary |
| `notify_contacts` | recovered itinerary and contact count | Message delivery | One or more opted-in contacts |
| `assess_eu261` | route, cause, severity | None | Always before regulatory filing |
| `file_eu261` | eligibility assessment | Claim creation/submission | Eligible plus auto-file authority |
| `file_card_claim` | card policy | Claim creation/submission | Card auto-file authority |

### 6.5 Guardrails

| Guardrail | Enforcement |
|---|---|
| Maximum autonomy budget | Loop stops after 14 turns |
| Duplicate side-effect prevention | Any repeated tool selection terminates the run as failed |
| Rebooking authority | Planner returns `needs_approval` if `autoRecover` is false |
| Regulatory eligibility gate | `file_eu261` is reachable only after an eligible assessment |
| Contextual minimization | Hotel, car, and contact tools run only when corresponding context exists |
| Exception containment | Tool exceptions become failed observations rather than escaping the loop |
| Temporal retries | Each activity has a maximum of three attempts with exponential backoff |

### 6.6 Planner extensibility

`RecoveryPlanner` is an interface. `PolicyRecoveryPlanner` is the default deterministic implementation. A model-backed planner can be introduced without changing the loop or tool executor, provided it:

- returns the same `AgentDecision` contract;
- is invoked from an activity when non-deterministic model calls are required;
- receives only bounded, redacted state;
- remains subject to the duplicate-tool and turn-budget guards;
- cannot directly execute provider side effects.

---

## 7. End-to-end disruption recovery

### 7.1 Webhook-to-workflow sequence

```mermaid
sequenceDiagram
    autonumber
    participant F as Flight status provider
    participant A as Fastify API
    participant D as PostgreSQL
    participant T as Temporal server
    participant W as Floyage worker
    participant P as Agent planner
    participant X as Tool activity

    F->>A: POST /webhooks/flightaware
    A->>A: Filter event type and delay threshold
    A->>D: Find future confirmed bookings by flight number

    loop each matched booking
        A->>D: Create Disruption
        A->>D: Set Booking.status = disrupted
        A->>D: Create RecoveryRun(status=running)
        A->>T: Start recoveryWorkflow
        A->>D: Save Temporal workflow ID
    end

    T->>W: Dispatch workflow task
    W->>D: loadRecoveryAgentContext activity
    D-->>W: Booking, disruption, preferences, contacts

    loop until terminal state
        W->>P: decide(current state)
        P-->>W: one tool and reason
        W->>T: schedule executeRecoveryAgentTool
        T->>X: activity task with retry policy
        X->>D: create RecoveryStep(status=running)
        X->>X: execute tool adapter
        X->>D: persist observation and final step status
        X-->>W: AgentObservation
    end

    W->>D: completeRecoveryAgentRun
    W-->>T: workflow completed
    A-->>F: matched and processed counts
```

### 7.2 Webhook filtering

- Accepted disruption types: `cancelled`, `diverted`, and `delayed`.
- Delays under 1,800 seconds are acknowledged and skipped.
- Matching requires a case-insensitive flight number, a future departure, and booking status `confirmed`.
- Bookings are processed concurrently with `Promise.allSettled`; one booking failure does not prevent other matches from starting.
- The response reports `matched` and `processed` counts.

### 7.3 Workflow identifiers

| Identifier | Format or source | Purpose |
|---|---|---|
| Disruption ID | Prisma CUID | Domain disruption record |
| Recovery run ID | Prisma CUID | Database parent for agent steps |
| Workflow ID | `recovery-{disruptionId}` | Temporal idempotency and lookup |
| Task queue | `floyage-recovery` | Worker routing |

---

## 8. API reference

All routes are served by Fastify on port `3001`. CORS allows the configured `WEB_URL`, `http://localhost:3000`, and `http://localhost:3002`.

### 8.1 Platform and agent

| Method | Path | Purpose | Backing services |
|---|---|---|---|
| `GET` | `/health` | API liveness and timestamp | None |
| `GET` | `/api/agent` | Agent metadata, guardrails, and tool catalog | None |
| `POST` | `/api/agent/demo` | Execute deterministic local-safe scenario | `@floyage/agent` |

`POST /api/agent/demo` accepts partial `RecoveryAgentContext` overrides. Unsupported disruption types return `400`. It does not write to the database or call third-party providers.

### 8.2 Flight disruption intake

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/webhooks/flightaware` | Process material disruptions and start recoveries |
| `POST` | `/webhooks/flightaware/test` | Return a development-only fake event |

The current test route constructs and returns an event; it does not internally invoke the primary webhook handler.

### 8.3 Dashboard

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/dashboard/stats?clerkId=...` | Claim count, recovered value, demo success rate, demo average time |
| `GET` | `/api/dashboard/recoveries?clerkId=...` | Recovery runs with booking, disruption, and steps |
| `GET` | `/api/dashboard/claims?clerkId=...` | Claims with booking context |
| `POST` | `/api/dashboard/seed` | Reset and create local demonstration records |

If no matching user exists, read endpoints return static mock data. The seed route writes a traveler, preferences, card benefits, card, bookings, disruption, recovery steps, and claims.

### 8.4 Natural-language search

| Method | Path | Input | Output |
|---|---|---|---|
| `POST` | `/api/nlp-search` | `{ query: string }` | Parsed `NlpSearchParams` or `422` |

The request is validated with Zod, sent to Ollama `/api/chat` with `format: json`, and parsed into the shared search contract. The UI currently renders deterministic mock flight offers from those extracted parameters.

### 8.5 Billing and card benefits

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/billing/subscribe` | Create Stripe subscription checkout session |
| `POST` | `/api/billing/webhook` | Synchronize subscription create/update events |
| `POST` | `/api/cards/detect-benefits` | Match a six-digit BIN against 4/5/6-digit prefixes |

BIN matching prefers the longest prefix and returns delay, cancellation, baggage, and auto-file benefit fields.

### 8.6 Error behavior

- Zod validation errors use Fastify's error path unless handled locally.
- Dashboard database errors return `500` with a compact message.
- NLP provider or JSON failures return `422`.
- Invalid Stripe signatures return `400`.
- The agent demo returns `ok: false` only when its run status is `failed`.

---

## 9. Web application

### 9.1 Route map

```mermaid
flowchart LR
    Root["/ Public landing"]
    Agent["/agent Public agent console"]
    SignIn["/sign-in Public"]
    SignUp["/sign-up Public"]
    Dashboard["/dashboard Protected"]

    Root --> Agent
    Root --> SignIn
    Root --> SignUp
    SignIn --> Dashboard
    Agent -->|demo REST call| AgentAPI["/api/agent/demo"]
    Dashboard --> DashboardAPI["/api/dashboard endpoints"]
    Dashboard --> NLPAPI["/api/nlp-search"]
    Dashboard --> Webhook["/webhooks/flightaware"]
```

### 9.2 Agent console

The agent console is intentionally independent of Clerk so it remains usable in a local, offline demonstration. It provides:

- operational header and Temporal UI link;
- runtime state, planner, tool-call count, and safety-budget metrics;
- disrupted route and linked-reservation context;
- traveler authority toggle;
- live grouped decision timeline;
- completed and approval-required states;
- responsive desktop and mobile layouts.

The console calls the local-safe demo API. It does not start a Temporal workflow.

### 9.3 Dashboard

The protected dashboard contains three tabs:

1. **Disruptions** — active recovery cards and step progress.
2. **Claims & Payouts** — regulatory and card claims.
3. **Gemma AI search** — natural-language parsing plus mock offers.

It polls statistics, recoveries, and claims every four seconds. The Zustand recovery store exists for event-driven step updates but is not currently wired into the page.

### 9.4 Authentication boundary

Public routes are `/`, `/agent`, `/sign-in`, and `/sign-up`. Clerk middleware protects all other matched application routes. Clerk providers are scoped to the dashboard and authentication pages so public pages do not wait for the external identity script to hydrate.

---

## 10. Temporal worker and activities

### 10.1 Worker configuration

| Setting | Value |
|---|---|
| Task queue | `floyage-recovery` |
| Maximum concurrent activity executions | `10` |
| Activity start-to-close timeout | `5 minutes` |
| Maximum attempts | `3` |
| Initial retry interval | `5 seconds` |
| Backoff coefficient | `2` |
| Maximum retry interval | `30 seconds` |

### 10.2 Replay boundary

The workflow may execute only deterministic logic. Database access, current time, provider calls, and other non-deterministic operations belong in activities.

```mermaid
flowchart LR
    subgraph Workflow[Deterministic workflow sandbox]
        Loop[runRecoveryAgent]
        Planner[PolicyRecoveryPlanner]
        Memory[AgentState]
    end

    subgraph Activities[Non-deterministic activities]
        Context[loadRecoveryAgentContext]
        Execute[executeRecoveryAgentTool]
        Complete[completeRecoveryAgentRun]
    end

    Loop --> Planner
    Planner --> Memory
    Loop --> Context
    Loop --> Execute
    Loop --> Complete
    Activities --> DB[(PostgreSQL)]
    Activities --> External[External providers]
```

### 10.3 Generic activity adapter

`executeRecoveryAgentTool` creates a `RecoveryStep` before dispatch. On success it persists the observation data and marks the step `success` or `failed`. On exception it records the error and rethrows so Temporal can retry the activity.

### 10.4 Provider activity maturity

| Activity | Database lifecycle | Domain calculation | External provider |
|---|---|---|---|
| Context loading | Implemented | Implemented | Not required |
| Search/rank alternatives | Step persisted | Deterministic placeholder | Stub |
| Rebook flight | Step persisted | Placeholder result | Duffel call stubbed |
| Car update | Step persisted | Placeholder result | Provider stubbed |
| Hotel notification | Step persisted | Placeholder result | Provider stubbed |
| Contact notification | Step persisted | Placeholder result | Twilio call stubbed |
| EU261 assessment | Step persisted | Implemented | Not required |
| EU261 filing | Step persisted | Placeholder result | Filing provider stubbed |
| Card claim filing | Step persisted | Placeholder result | Issuer/provider stubbed |

Stub activities currently return `status: stub` and are treated as non-failed observations. They prove orchestration and persistence, not real provider completion.

---

## 11. Data architecture

### 11.1 Entity relationship diagram

```mermaid
erDiagram
    User ||--o| UserPreferences : has
    User ||--o{ Contact : owns
    User ||--o{ Booking : owns
    User ||--o{ Claim : files
    User ||--o{ RecoveryRun : owns
    User ||--o| Subscription : has
    User ||--o{ UserCard : stores
    BinBenefit ||--o{ UserCard : describes
    Booking ||--o{ Disruption : experiences
    Booking ||--o{ Claim : supports
    Disruption ||--o{ RecoveryRun : triggers
    RecoveryRun ||--o{ RecoveryStep : contains

    User {
        string id PK
        string clerkId UK
        string email UK
        string name
        string phone
    }
    UserPreferences {
        string id PK
        string userId FK
        string seatPreference
        string homeAirport
        string cabinClass
        boolean autoRecoverEnabled
        boolean autoFileEU261
        boolean autoFileCardClaim
    }
    Booking {
        string id PK
        string userId FK
        string pnr
        string flightNum
        string depAirport
        string arrAirport
        datetime depTime
        datetime arrTime
        string status
        json rawGdsData
    }
    Disruption {
        string id PK
        string bookingId FK
        string type
        string reason
        int delayMinutes
        datetime detectedAt
    }
    RecoveryRun {
        string id PK
        string disruptionId FK
        string userId FK
        string status
        string temporalWorkflowId UK
        int valueRecoveredCents
    }
    RecoveryStep {
        string id PK
        string runId FK
        string type
        string status
        json result
        string errorMsg
    }
    Claim {
        string id PK
        string userId FK
        string bookingId FK
        string type
        int amountCents
        string currency
        string status
    }
```

### 11.2 Model responsibilities

| Model | Responsibility |
|---|---|
| `User` | Identity anchor and owner for bookings, runs, claims, cards, contacts, preferences |
| `UserPreferences` | Travel defaults and agent authorization flags |
| `Contact` | Opted-in notification targets |
| `Booking` | Passenger itinerary, route, source, status, and optional raw GDS metadata |
| `Disruption` | Material event attached to a booking |
| `RecoveryRun` | One agent/workflow attempt for a disruption |
| `RecoveryStep` | Persisted tool execution and observation |
| `Claim` | Regulatory, insurance, baggage, or card claim |
| `UserCard` | Stored BIN metadata, last four digits, and benefit relationship |
| `BinBenefit` | Benefit rules indexed by card prefix |
| `Subscription` | Stripe subscription state |

### 11.3 Lifecycle state model

```mermaid
stateDiagram-v2
    state Booking {
        [*] --> confirmed
        confirmed --> disrupted
        disrupted --> rebooked
        disrupted --> cancelled
        rebooked --> completed
    }

    state RecoveryRun {
        [*] --> pending
        pending --> running
        running --> completed
        running --> partial
        running --> failed
    }

    state RecoveryStep {
        [*] --> pending
        pending --> running
        running --> success
        running --> failed
        pending --> skipped
    }
```

### 11.4 Indexes and deletion

- `Booking(flightNum, depTime)` supports disruption-to-booking matching.
- `Booking(userId)` supports user dashboards.
- Most child relations cascade on parent deletion.
- `temporalWorkflowId` is unique for workflow correlation.
- The Prisma client is cached on `globalThis` outside production to avoid development hot-reload connection churn.

---

## 12. EU261 and UK261 engine

### 12.1 Assessment flow

```mermaid
flowchart TD
    Flight[Flight facts] --> Jurisdiction{"Covered departure or covered carrier and arrival?"}
    Jurisdiction -- No --> None[Not eligible: no jurisdiction]
    Jurisdiction -- Yes --> Severity{"Cancelled or arrival delay at least 180 minutes?"}
    Severity -- No --> Threshold[Not eligible: threshold]
    Severity -- Yes --> Extraordinary{"Extraordinary circumstances?"}
    Extraordinary -- Yes --> Denied[Not eligible: extraordinary circumstances]
    Extraordinary -- No --> Distance[Calculate haversine distance]
    Distance --> Band{"Distance band"}
    Band -->|up to 1500 km| EUR250[EUR 250]
    Band -->|1501 to 3500 km| EUR400[EUR 400]
    Band -->|over 3500 km| EUR600[EUR 600]
    EUR600 --> IntraEU{"Both airports in EU?"}
    IntraEU -- Yes --> Cap[Cap at EUR 400]
    IntraEU -- No --> Eligible[Eligible]
    EUR250 --> Eligible
    EUR400 --> Eligible
    Cap --> Eligible
```

### 12.2 Rules encoded

- EU departures are covered.
- EU-carrier arrivals into the EU are covered.
- UK departures and covered-carrier arrivals are evaluated under UK261.
- Cancellation or a delay of at least 180 minutes is required.
- If actual and scheduled arrival times are present, arrival delay is authoritative.
- Haversine distance determines compensation bands.
- Intra-EU routes over 1,500 km are capped at EUR 400.

### 12.3 Extraordinary-circumstance classification

Recognized extraordinary signals include ATC, flow management, strikes, security events, bird strikes, airport or severe-weather closures, volcanic ash, political unrest, and pandemics. Technical, maintenance, operational, crew, and late-aircraft causes are explicitly not treated as extraordinary by the keyword rules.

This is deterministic eligibility guidance, not a substitute for legal review. Production filing should retain source evidence and rule-version metadata.

---

## 13. Authentication, authorization, and safety

### 13.1 Current controls

- Clerk protects non-public Next.js routes.
- Helmet installs baseline HTTP response headers on the API.
- API CORS is restricted to configured and local web origins.
- Zod validates NLP, billing subscription, and BIN lookup bodies.
- Stripe webhook signatures are checked before subscription synchronization.
- Agent authorization flags are loaded into planner context.
- The agent console uses a sandbox executor and cannot perform real provider actions.

### 13.2 Trust boundaries

```mermaid
flowchart LR
    Internet[Untrusted internet]
    Browser[Browser trust boundary]
    API[API trust boundary]
    Workflow[Temporal trust boundary]
    Provider[Provider trust boundary]
    Data[(Sensitive traveler data)]

    Internet --> Browser
    Internet --> API
    Browser --> API
    API --> Workflow
    Workflow --> Provider
    API --> Data
    Workflow --> Data
```

### 13.3 Required production hardening

1. Apply API-side Clerk token verification and derive user identity from the token, not `clerkId` query input.
2. Verify FlightAware webhook authenticity and add replay protection.
3. Configure Fastify raw-body handling before relying on Stripe signature verification.
4. Validate the complete FlightAware and agent-demo payloads with Zod.
5. Encrypt sensitive loyalty, contact, PNR, and card metadata at rest.
6. Redact PII from logs, workflow histories, traces, and provider errors.
7. Require explicit approval tokens for side effects that exceed traveler policy.
8. Add idempotency keys to all provider bookings, notifications, and filings.
9. Separate operator simulation routes from production ingress.

---

## 14. Failure handling and durability

### 14.1 Failure layers

| Layer | Failure behavior |
|---|---|
| Web UI | Displays request error; state remains local and rerunnable |
| Fastify | Returns route-specific status; logs request and response metadata |
| Webhook fan-out | Uses `Promise.allSettled` so one booking does not block others |
| Temporal workflow | Replays durable history after worker restart |
| Temporal activity | Retries up to three times with exponential backoff |
| Agent tool | Exception becomes a failed observation after activity retry behavior |
| Agent planner | Converts failed search into partial escalation; terminal summary reflects failed tools |
| Database step | Records running, success, failed, result, and error details |

### 14.2 Idempotency considerations

Temporal workflow IDs prevent starting two workflows with the same disruption ID, but database records are created before workflow start. A repeated webhook can still create a second disruption and recovery run. Production intake should persist provider event IDs under a unique constraint and make creation plus workflow start transactional through an outbox or a reconciliation job.

### 14.3 Recovery status mapping

| Agent result | RecoveryRun status |
|---|---|
| `completed` | `completed` |
| `failed` | `failed` |
| `needs_approval` | `partial` |
| `partial` | `partial` |

---

## 15. Deployment topology

### 15.1 Local deployment

```mermaid
flowchart TB
    subgraph Host[Developer host]
        Web["Next.js process<br/>3000 or 3002"]
        API["Fastify process<br/>3001"]
        Worker[Temporal worker process]
        Ollama["Optional Ollama<br/>11434"]

        subgraph Docker[Docker Compose]
            PG[("PostgreSQL<br/>5432")]
            TS["Temporal server<br/>7233"]
            TUI["Temporal UI<br/>8080"]
        end
    end

    Web --> API
    API --> PG
    API --> TS
    Worker --> TS
    Worker --> PG
    TUI --> TS
    API --> Ollama
```

Docker Compose starts only PostgreSQL, Temporal, and Temporal UI. The web, API, worker, and optional Ollama processes run separately.

### 15.2 kind deployment

The kind profile deploys the complete core runtime into one `floyage` namespace. Application images are built locally, loaded directly into the kind node, and never require a registry.

```mermaid
flowchart TB
    Browser[Host browser]

    subgraph Kind["kind cluster: floyage"]
        subgraph Namespace["namespace: floyage"]
            WebSvc["Web NodePort 30080"] --> WebPod["Next.js pod"]
            APISvc["API NodePort 30081"] --> APIPod["Fastify pod"]
            UISvc["Temporal UI NodePort 30088"] --> UIPod["Temporal UI pod"]
            APIPod --> PGService["PostgreSQL service"] --> PGPod[(PostgreSQL pod)]
            APIPod --> TemporalService["Temporal service"] --> TemporalPod["Temporal server pod"]
            WorkerPod["Worker pod"] --> TemporalService
            WorkerPod --> PGService
            UIPod --> TemporalService
            Config[ConfigMap] --> APIPod
            Config --> WorkerPod
            Secrets[Secret] --> APIPod
            Secrets --> WorkerPod
            Secrets --> WebPod
        end
    end

    Browser -->|localhost:30080| WebSvc
    Browser -->|localhost:30081| APISvc
    Browser -->|localhost:30088| UISvc
```

| Deployment | Image | Readiness contract | State |
|---|---|---|---|
| `floyage-web` | `floyage-web:kind` | `GET /agent` | Stateless |
| `floyage-api` | `floyage-api:kind` | `GET /ready`, including SQL query | Stateless |
| `floyage-worker` | `floyage-worker:kind` | `GET /health` after Temporal connection | Stateless; workflow state is in Temporal |
| `floyage-postgres` | `postgres:16-alpine` | `pg_isready` | Disposable `emptyDir` in kind |
| `floyage-temporal` | `temporalio/auto-setup:1.23.0` | TCP 7233 | Metadata in PostgreSQL |
| `floyage-temporal-ui` | `temporalio/ui:2.26.2` | `GET /` | Stateless |

The API and worker both have an init container that runs `prisma db push` against the in-cluster database. This makes a fresh namespace self-initializing while remaining safe if both deployments start concurrently. Credentials are materialized by `scripts/kind/deploy.sh` from ignored local environment files; no provider secrets live in the Kubernetes YAML.

The smoke test verifies more than pod readiness. It exercises API liveness and database readiness, runs the bounded local recovery agent, parses a natural-language itinerary, seeds relational data, sends a disruption webhook, waits for the resulting Temporal workflow to finish through the worker, reads the persisted recovery, and loads both web UIs.

```mermaid
sequenceDiagram
    participant Test as Smoke test
    participant API as Fastify API
    participant DB as PostgreSQL
    participant Temporal as Temporal
    participant Worker as Recovery worker
    participant Web as Next.js and Temporal UI

    Test->>API: GET /health and /ready
    API->>DB: SELECT 1
    Test->>API: POST /api/agent/demo
    API-->>Test: completed bounded trace
    Test->>API: POST /api/dashboard/seed
    API->>DB: seed traveler and booking
    Test->>API: POST /webhooks/flightaware
    API->>Temporal: start recovery workflow
    Temporal->>Worker: workflow and activity tasks
    Worker->>DB: persist steps and terminal status
    Test->>API: poll recovery state
    API-->>Test: completed or partial workflow
    Test->>Web: GET agent UI and Temporal UI
```

Run `npm run kind:deploy` for first deployment, `npm run kind:smoke` to verify an existing deployment, and `npm run kind:delete` to remove it. The optional Ollama deployment is not enabled by default because downloading and serving a model materially increases local memory and startup time; the API remains functional through its deterministic fallback parser.

#### 15.2.1 Deployment artifact inventory

| Artifact | Responsibility |
|---|---|
| `.dockerignore` | Removes local dependencies, builds, credentials, Git metadata, and screenshots from image contexts |
| `Dockerfile.web` | Builds the Next.js production bundle with browser-visible API and Temporal UI URLs |
| `Dockerfile.api` | Generates Prisma, compiles shared agent/API packages, and runs Fastify under `tini` |
| `Dockerfile.worker` | Generates Prisma, compiles agent/worker packages, and runs the Temporal worker under `tini` |
| `deploy/kind/cluster.yaml` | Creates the `floyage` control-plane node and maps host ports 30080, 30081, and 30088 |
| `deploy/k8s/namespace.yaml` | Owns the isolated `floyage` namespace |
| `deploy/k8s/configmap.yaml` | Supplies non-secret service discovery, CORS, environment, and NLP fallback settings |
| `deploy/k8s/postgres.yaml` | Runs PostgreSQL and its internal ClusterIP service |
| `deploy/k8s/temporal.yaml` | Runs Temporal auto-setup against PostgreSQL and exposes gRPC inside the cluster |
| `deploy/k8s/temporal-ui.yaml` | Runs the Temporal console and exposes it through NodePort 30088 |
| `deploy/k8s/api.yaml` | Runs the API, database initializer, health probes, resource policy, ClusterIP, and NodePort 30081 |
| `deploy/k8s/worker.yaml` | Runs the recovery task-queue worker, initializer, and worker health probes |
| `deploy/k8s/web.yaml` | Runs the web application with probes and NodePort 30080 |
| `deploy/k8s/kustomization.yaml` | Defines the complete core resource set applied by `kubectl apply -k` |
| `deploy/k8s/optional/ollama.yaml` | Optional CPU/GPU-intensive local model server; excluded from the default kustomization |
| `scripts/kind/build-images.sh` | Builds all application images with the kind browser URLs baked into Next.js |
| `scripts/kind/deploy.sh` | Creates/reuses the cluster, loads images, materializes secrets, applies resources, rolls out, and verifies |
| `scripts/kind/smoke-test.sh` | Waits for all deployments and starts the functional smoke suite |
| `scripts/kind/smoke-test.mjs` | Exercises health, agent, NLP, persistence, webhook, Temporal, worker, and UI paths |

#### 15.2.2 Build and deployment pipeline

```mermaid
flowchart LR
    Source[Workspace source] --> Build[Build three OCI images]
    Env[Ignored local env files] --> Secret[Create or update Kubernetes Secret]
    Build --> Load[kind load docker-image]
    KindConfig[Kind cluster config] --> Cluster[Create or reuse cluster]
    Load --> Node[Control-plane containerd]
    Manifests[Kustomize resource set] --> Apply[kubectl apply]
    Secret --> Apply
    Cluster --> Apply
    Node --> Restart[Restart application deployments]
    Apply --> Restart
    Restart --> Rollout[Wait for six Available deployments]
    Rollout --> Smoke[Run functional smoke test]
    Smoke --> Ready[Verified local platform]
```

The three locally built images intentionally use stable `:kind` tags. `deploy.sh` therefore performs a rollout restart after loading images so an existing cluster cannot continue running an older image with the same tag. Infrastructure pods are left undisturbed on application-only redeploys.

#### 15.2.3 Network and service-discovery contract

| Consumer | Destination | Address used inside cluster | Host exposure |
|---|---|---|---|
| Browser | Web | n/a | `localhost:30080` → NodePort 30080 → pod 3000 |
| Browser/dashboard | API | n/a | `localhost:30081` → NodePort 30081 → pod 3001 |
| Browser/operator | Temporal UI | n/a | `localhost:30088` → NodePort 30088 → pod 8080 |
| API | PostgreSQL | `floyage-postgres:5432` | None |
| API | Temporal | `floyage-temporal:7233` | None |
| Worker | PostgreSQL | `floyage-postgres:5432` | None |
| Worker | Temporal | `floyage-temporal:7233` | None |
| Temporal server | PostgreSQL | `floyage-postgres:5432` | None |
| Temporal UI | Temporal server | `floyage-temporal:7233` | None |
| API | Optional Ollama | `floyage-ollama:11434` | None |

Only browser-facing services use NodePort. PostgreSQL, Temporal gRPC, the worker health server, and optional Ollama remain cluster-internal. The kind node's `extraPortMappings` make those NodePorts reachable from the host without an ingress controller.

#### 15.2.4 Startup and readiness ordering

1. kind creates the control-plane node and Kubernetes system services.
2. Application images are loaded into the node's container runtime.
3. The namespace and `floyage-app-secrets` Secret are created.
4. Kustomize applies PostgreSQL, Temporal, Temporal UI, API, worker, web, ConfigMap, and services.
5. PostgreSQL becomes ready through `pg_isready`.
6. API and worker init containers repeatedly run Prisma synchronization until PostgreSQL accepts connections.
7. Temporal auto-setup creates its schemas and starts gRPC on port 7233.
8. The worker explicitly connects to `TEMPORAL_ADDRESS`; only then does `/health` return 200.
9. API readiness runs a real `SELECT 1`; web and Temporal UI readiness load their public routes.
10. Deployment rollout gates complete before the functional smoke test begins.

This ordering is dependency-driven rather than sleep-driven. Restarting PostgreSQL or Temporal temporarily removes dependent pods from readiness without requiring a new image.

#### 15.2.5 Health, resource, and state model

| Component | Liveness | Readiness | CPU request | Memory request / limit | Persistence |
|---|---|---|---:|---:|---|
| Web | `GET /agent` | `GET /agent` | 50m | 128Mi / 512Mi | Stateless |
| API | `GET /health` | `GET /ready` plus SQL | 100m | 128Mi / 512Mi | PostgreSQL |
| Worker | `GET /health` | `GET /health` after Temporal connection | 100m | 128Mi / 512Mi | Temporal history and PostgreSQL |
| PostgreSQL | `pg_isready` | `pg_isready` | 100m | 128Mi / 512Mi | `emptyDir` for disposable kind data |
| Temporal | TCP 7233 | TCP 7233 | 200m | 256Mi / 1Gi | PostgreSQL |
| Temporal UI | n/a | `GET /` | 50m | 64Mi / 256Mi | Stateless |

The default profile is intentionally disposable. Deleting the cluster deletes PostgreSQL data. A persistent development profile should replace `emptyDir` with a PersistentVolumeClaim; production should use managed PostgreSQL and a supported Temporal deployment or Temporal Cloud.

#### 15.2.6 Configuration and secret flow

```mermaid
flowchart TB
    ApiEnv[apps/api/.env] --> DeployScript[deploy.sh]
    WebEnv[apps/web/.env.local] --> DeployScript
    InternalDB[Generated in-cluster DATABASE_URL] --> DeployScript
    DeployScript --> KSecret[floyage-app-secrets]
    KConfig[floyage-config ConfigMap] --> API
    KConfig --> Worker
    KSecret --> API
    KSecret --> Worker
    KSecret --> Web
    BuildArgs[Public kind URLs and Clerk publishable key] --> WebImage[Next.js image]
```

Provider keys remain in ignored local files and are sent only to the local cluster Secret. `DATABASE_URL` is always replaced with the cluster service address, preventing accidental connection to the developer-host database. `NEXT_PUBLIC_*` values are public build-time inputs and must never contain secrets.

#### 15.2.7 Operations and troubleshooting

```bash
# First deployment or full rebuild
npm run kind:deploy

# Redeploy already-built images
npm run kind:deploy -- --skip-build

# Repeat the E2E verification
npm run kind:smoke

# Inspect workload state and logs
kubectl -n floyage get pods -o wide
kubectl -n floyage logs deployment/floyage-api --tail=200
kubectl -n floyage logs deployment/floyage-worker --tail=200
kubectl -n floyage describe deployment floyage-worker

# Remove all disposable cluster state
npm run kind:delete
```

| Symptom | Primary check | Likely cause |
|---|---|---|
| API pod waits in init | PostgreSQL pod and init-container logs | Database not ready or invalid `DATABASE_URL` |
| Worker crash-loops | Worker logs and `TEMPORAL_ADDRESS` | Temporal DNS/address unavailable |
| Web loads but API calls fail | Browser network panel and API `/ready` | Wrong build-time `NEXT_PUBLIC_API_URL` or CORS origin |
| NLP returns fallback mode | API logs and optional Ollama pod | Expected when Ollama is not deployed or model is absent |
| Host port is unavailable | `docker ps` and kind node mappings | Another process owns 30080, 30081, or 30088 |
| Updated code is not visible | Pod image ID and rollout timestamp | Image was rebuilt but not loaded/restarted |

### 15.3 Local startup order

1. `npm install`
2. Copy and configure application environment files.
3. `docker compose up -d`
4. `npm run db:generate`
5. `npm run db:push`
6. Start API, worker, and web processes with `npm run dev`, or start each workspace independently.
7. Optionally start Ollama with the configured Gemma model.
8. Run `npm run smoke-test`.

### 15.4 Production target topology

```mermaid
flowchart TB
    CDN[CDN and edge security] --> WebFleet[Stateless Next.js fleet]
    WebFleet --> APIGW[API gateway and auth]
    APIGW --> APIFleet[Stateless Fastify fleet]
    APIFleet --> DB[(Managed PostgreSQL primary and replicas)]
    APIFleet --> EventBus[Durable webhook ingress or outbox]
    EventBus --> TemporalCloud[Temporal cluster or cloud]
    TemporalCloud --> WorkerFleet[Autoscaled worker fleet]
    WorkerFleet --> DB
    WorkerFleet --> Providers[Rate-limited provider adapters]
    APIFleet --> Cache[(Redis cache)]
    WebFleet --> Realtime[Realtime event gateway]
    WorkerFleet --> Realtime
    Logs[Central logs, metrics, and traces]
    APIFleet --> Logs
    WorkerFleet --> Logs
```

---

## 16. Configuration

### 16.1 Core variables

| Variable | Consumer | Purpose |
|---|---|---|
| `DATABASE_URL` | API, worker, Prisma | PostgreSQL connection |
| `WEB_URL` | API | CORS and Stripe redirect origin |
| `CORS_ORIGINS` | API | Additional comma-separated browser origins |
| `PORT` | API | Fastify port, default `3001` |
| `NEXT_PUBLIC_API_URL` | Web | API base URL, default `http://localhost:3001` |
| `TEMPORAL_ADDRESS` | API, worker | Temporal endpoint, default `localhost:7233` |
| `TEMPORAL_NAMESPACE` | API | Temporal namespace, default `default` |
| `WORKER_HEALTH_PORT` | Worker | Kubernetes probe server, default `3002` |
| `NLP_FALLBACK_ENABLED` | API | Deterministic parser when Ollama is unavailable |
| `CLERK_SECRET_KEY` | API or auth environment | Server identity configuration |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Web | Clerk browser configuration |

### 16.2 Optional integrations

| Variable | Integration |
|---|---|
| `OLLAMA_URL`, `OLLAMA_MODEL` | Local natural-language parser |
| `FLIGHTAWARE_API_KEY` | Flight status provider |
| `DUFFEL_API_KEY` | Flight search and rebooking |
| `TWILIO_SID`, `TWILIO_TOKEN` | SMS and WhatsApp |
| `STRIPE_SECRET_KEY` | Stripe API |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook validation |
| `STRIPE_PRICE_CONSUMER`, `STRIPE_PRICE_TEAM`, `STRIPE_PRICE_ENTERPRISE` | Subscription plans |
| `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER` | Realtime recovery updates |
| `GOOGLE_MAPS_KEY`, `SENDGRID_API_KEY` | Planned mapping and email integrations |

Secrets must not use placeholder values outside local development.

---

## 17. Observability

### 17.1 Existing signals

- Fastify structured request logs and response timing.
- Worker startup and Temporal SDK state logs.
- Workflow logs for each `agent.thought`, `agent.action`, `agent.observation`, and completion.
- Temporal workflow history and UI.
- Recovery runs and steps persisted in PostgreSQL.
- Agent demo trace returned to the browser.

### 17.2 Correlation keys

Every production log and trace should include:

- `userId` only when appropriately redacted;
- `bookingId`;
- `disruptionId`;
- `runId`;
- `temporalWorkflowId`;
- agent `turn`;
- agent `tool`;
- external provider request or idempotency ID.

### 17.3 Recommended metrics

| Metric | Type |
|---|---|
| Webhook events accepted, skipped, matched, and failed | Counter |
| Recovery runs by terminal status | Counter |
| Agent turns per run | Histogram |
| Tool success, failure, and retry count | Counter |
| Time to replacement offer and completed rebooking | Histogram |
| Approval-required rate | Gauge/counter |
| Provider latency and rate-limit response | Histogram/counter |
| EU261 eligibility and filing conversion | Counter |
| Temporal task-queue backlog and schedule-to-start latency | Gauge/histogram |

---

## 18. Testing and validation

### 18.1 Current automated tests

`packages/agent/src/agent.test.ts` verifies:

1. a cancelled itinerary is inspected, searched, ranked, and rebooked; linked actions execute; an ineligible EU261 claim is skipped; and the card path runs;
2. disabling `autoRecover` stops after ranking with `needs_approval` and never invokes `rebook_flight`.

### 18.2 Build validation

`npm run build` uses Turborepo to compile the agent package, API, worker, and Next.js application. Next.js also performs lint and TypeScript validation during its production build.

### 18.3 kind end-to-end validation

`npm run kind:smoke` is the deployment acceptance test. A successful run proves the following connected behavior:

1. every Kubernetes Deployment reports `Available`;
2. API liveness responds and API readiness can query PostgreSQL;
3. the API exposes the durable agent architecture descriptor;
4. the bounded local recovery agent reaches `completed` or a valid `partial` terminal state;
5. the NLP endpoint extracts a JFK-to-LHR request, using Ollama or deterministic fallback;
6. seed data is written to PostgreSQL;
7. a FlightAware-style cancellation matches exactly one confirmed booking;
8. the API starts a Temporal workflow on `floyage-recovery`;
9. the worker executes the workflow and persists a successful terminal recovery status;
10. the Next.js agent console and Temporal UI return successful HTTP responses.

The verified 2026-06-21 kind run completed all checks with six deployments at `1/1`, no application pod restarts, and a Temporal recovery workflow in `completed` state.

### 18.4 Recommended test pyramid

```mermaid
flowchart TB
    E2E["Small E2E suite<br/>webhook through Temporal and UI"]
    Integration["Integration tests<br/>Postgres, Temporal test server, provider adapters"]
    Contract["Contract tests<br/>webhooks and provider payloads"]
    Unit["Large unit suite<br/>planner, policies, EU261, validation"]

    Unit --> Contract --> Integration --> E2E
```

Priority additions:

- planner paths for delays, diversions, missing linked services, failed tools, and turn exhaustion;
- EU261 jurisdiction, distance-band, and extraordinary-circumstance tables;
- Temporal workflow replay tests;
- webhook idempotency and partial fan-out tests;
- API authentication and payload validation tests;
- Playwright coverage for completed and approval-required console states.

---

## 19. Known limitations

1. Provider activities are stubs and mark demonstration work successful without external confirmation.
2. Search and ranking in the worker use placeholder inventory; only the API demo returns rich mock offers.
3. The API does not currently enforce Clerk authentication or user ownership.
4. Flight webhook signatures and provider event idempotency are not implemented.
5. The Stripe webhook expects `rawBody`, but raw-body registration is not shown in the API bootstrap.
6. Dashboard identity is accepted through a query parameter and falls back to demo data.
7. Pusher publishing exists as a helper but is not connected to worker step events; the dashboard polls instead.
8. Agent working memory is durable in Temporal history and step records, but the complete trace is not stored as a dedicated database document.
9. There is no compensation action for a successful EU261 assessment when auto-file authority is false beyond simply skipping filing.
10. No cancellation compensation or rollback is implemented for partially completed provider side effects.
11. Docker Compose and the disposable kind profile each use one PostgreSQL server for both Floyage and Temporal databases.
12. The kind profile uses `emptyDir`; cluster deletion intentionally removes all local application and Temporal state.
13. The shared `RecoveryStepType` union still lists only the original six activity names, while the database and agent runtime now also emit inspect, search, rank, and assessment steps.

---

## 20. Production evolution

### Phase 1: correctness and security

- implement provider webhook validation and event idempotency;
- enforce API authentication and resource ownership;
- replace search, booking, messaging, and filing stubs with sandbox provider adapters;
- add provider idempotency keys and reconciliation jobs;
- configure raw-body handling for Stripe;
- version policy and EU261 rule evaluations.

### Phase 2: operational resilience

- use an outbox between database writes and workflow starts;
- introduce rate limits, circuit breakers, and provider-specific worker queues;
- publish step updates over Pusher or another realtime channel;
- add OpenTelemetry traces, dashboards, alerts, and SLOs;
- add human approval signals to resume waiting Temporal workflows.

### Phase 3: scale and intelligence

- partition active and historical bookings;
- cache active-flight-to-booking indexes;
- archive old workflow and claim evidence;
- add a constrained model planner as an optional decision provider;
- evaluate multiple recovery objectives such as earliest arrival, total trip cost, accessibility, and traveler loyalty;
- use simulation and offline traces to evaluate policy changes before rollout.

### Target recovery control loop

```mermaid
flowchart LR
    Event[Verified disruption event] --> Context[Assemble trusted context]
    Context --> Policy[Evaluate hard policy]
    Policy --> Plan[Planner proposes action]
    Plan --> Validate[Schema, authority, budget, and risk validation]
    Validate -->|approved| Execute[Idempotent provider tool]
    Validate -->|human required| Human[Approval signal]
    Human --> Execute
    Execute --> Evidence[Persist result and evidence]
    Evidence --> Replan{"Goal complete?"}
    Replan -- No --> Plan
    Replan -- Yes --> Close[Close run and notify traveler]
```

---

## Appendix A: Local ports

| Service | Process/Compose port | kind host port | kind internal address |
|---|---:|---:|---|
| Next.js web | `3000`; often previewed on `3002` | `30080` | `floyage-web:3000` |
| Fastify API | `3001` | `30081` | `floyage-api:3001` |
| Worker health | n/a | not exposed | pod port `3002` |
| PostgreSQL | `5432` | not exposed | `floyage-postgres:5432` |
| Temporal server | `7233` | not exposed | `floyage-temporal:7233` |
| Temporal UI | `8080` | `30088` | `floyage-temporal-ui:8080` |
| Ollama | `11434` | not exposed | `floyage-ollama:11434` when installed |

## Appendix B: Primary commands

```bash
npm install
docker compose up -d
npm run db:generate
npm run db:push
npm run dev
npm run build
npm run test --workspace=@floyage/agent
npm run smoke-test
npm run kind:build
npm run kind:deploy
npm run kind:smoke
npm run kind:delete
```

## Appendix C: Product screenshots

These captures use the current v3 agentic web bundle. Local-process and kind deployments render the same UI; only their API and Temporal endpoint configuration differs.

### Disruption recovery dashboard

![Disruption recovery dashboard](dashboard_disruption.png)

### Claims workspace

![Claims workspace](dashboard_claims.png)

### Natural-language trip search

![Natural-language trip search](dashboard_nlp_search.png)

### Agent recovery architecture

![Agent recovery architecture](agent_recovery_overview.png)

### Completed agent recovery trace

![Completed agent recovery trace](agent_recovery_completed.png)

## Appendix D: kind acceptance checklist

- [x] Docker, kind, and kubectl prerequisites available
- [x] Three application images build successfully
- [x] Images load into the `floyage` kind node
- [x] Namespace, ConfigMap, Secret, six Deployments, and five Services apply successfully
- [x] PostgreSQL and Prisma initialization complete
- [x] Temporal server and UI become ready
- [x] API SQL readiness succeeds
- [x] Worker connects to the configured Temporal service and polls `floyage-recovery`
- [x] Web/API/Temporal host mappings respond on 30080/30081/30088
- [x] Webhook-to-workflow-to-database smoke test completes
