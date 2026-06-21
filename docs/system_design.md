# System Design Document: Floyage (Trip Disruption Recovery Platform)

This document provides a comprehensive overview of the architecture, components, call flows, and database designs of Floyage. As a Google Principal Software Engineer, I also detail design tradeoffs, resilience mechanisms, and scalability pathways to elevate this system to global travel scale.

---

## 1. System Architecture Style

Floyage is designed as a **Microservices-oriented, Event-Triggered, and Orchestrated Saga** system. It leverages stateful workflows to manage highly complex, asynchronous, and long-running operations (such as rebooking flights or monitoring compensation claims which take weeks).

### Architectural Diagram

```mermaid
graph TD
    subgraph Client Layer
        Web["Next.js Web Frontend (Port 3000)"]
    end

    subgraph Authentication & CDN
        Clerk["Clerk Auth"]
    end

    subgraph API Gateway & Service Layer
        API["Fastify API Server (Port 3001)"]
    end

    subgraph Storage Layer
        DB[("PostgreSQL Database (Prisma)")]
    end

    subgraph Event & Workflow Orchestration
        Temp["Temporal.io Server (Port 7233)"]
        Worker["Temporal Worker Pool"]
    end

    subgraph Core AI Services
        Ollama["Local Gemma AI (Ollama - Port 11434)"]
    end

    subgraph External GDS & Flight APIs
        Duffel["Duffel API (GDS Rebooking)"]
        FlightAware["FlightAware AeroAPI"]
        Twilio["Twilio (SMS Gateway)"]
        Stripe["Stripe (Subscription & Claims Payouts)"]
    end

    %% Connections
    Web -->|Auth Sessions| Clerk
    Web -->|REST API Requests| API
    API -->|Read/Write User Data| DB
    API -->|Trigger Workflows| Temp
    Temp -->|Poll & Execute Tasks| Worker
    Worker -->|Read/Write Step Status| DB
    
    %% Webhook Triggers
    FlightAware -->|Flight Status Webhooks| API
    
    %% API External Integrations
    API -->|Local LLM Parsing| Ollama
    Worker -->|Search & Ticket Booking| Duffel
    Worker -->|SMS Notification Alerts| Twilio
    Worker -->|Subscription Sync & Card Payouts| Stripe
```

---

## 2. Component Design Details

### 2.1 Next.js Web Application (`apps/web`)
- **Role**: Client interface resembling premium travel hubs (Expedia/Trivago).
- **Core Functionality**:
  - Displays metrics, active recoveries, step timelines, and compensation claims.
  - Hosts a Gemma AI Natural Language search interface.
  - Implements a developer simulator panel to trigger mock webhooks.
- **Dependencies**: React, Next.js, Clerk (Auth Client), Pusher (Real-time updates).

### 2.2 Fastify API Server (`apps/api`)
- **Role**: API Gateway & Webhook handler.
- **Core Functionality**:
  - `POST /webhooks/flightaware`: Parses incoming flight disruptions (cancelled, delayed, diverted) and maps them to active passenger bookings.
  - `POST /api/nlp-search`: Interfaces with Ollama to extract travel coordinates using Gemma.
  - `/api/dashboard/*`: Returns user statistics, active recovery steps, and billing data.
  - Interfaces with the Temporal Client to start workflows.

### 2.3 Temporal Worker & Orchestrator (`apps/worker`)
- **Role**: Stateful orchestration pool.
- **Core Functionality**:
  - Hosts `recoveryWorkflow` representing the Saga transaction.
  - Hosts independent, retriable **Activities**:
    - `rebookFlight` (via Duffel API)
    - `updateCarRental` / `notifyHotel` / `notifyContacts` (via Twilio/Stripe/Pusher)
    - `fileEU261` (EU compensation processing)
    - `fileCardClaim` (credit card trip protection benefits filing)

---

## 3. Data Design & Entity Relationship Diagram (ERD)

The PostgreSQL schema is managed via Prisma and focuses on decoupling bookings, disruptions, recoveries, and financial claims.

```mermaid
erDiagram
    User ||--o| UserPreferences : "has"
    User ||--o{ Booking : "makes"
    User ||--o{ Claim : "claims"
    User ||--o{ RecoveryRun : "monitors"
    User ||--o| Subscription : "subscribes"
    User ||--o{ UserCard : "registers"

    UserCard }|--|| BinBenefit : "derives"

    Booking ||--o{ Disruption : "experiences"
    Booking ||--o{ Claim : "references"

    Disruption ||--o{ RecoveryRun : "spawns"
    RecoveryRun ||--o{ RecoveryStep : "executes"

    User {
        string id PK
        string clerkId UNIQUE
        string email UNIQUE
        string name
        string phone
        datetime createdAt
    }

    UserPreferences {
        string id PK
        string userId FK
        string seatPreference
        string cabinClass
        boolean autoRecoverEnabled
        boolean autoFileEU261
        boolean autoFileCardClaim
    }

    Booking {
        string id PK
        string userId FK
        string pnr
        string airline
        string flightNum
        string depAirport
        string arrAirport
        datetime depTime
        datetime arrTime
        string status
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
        int valueRecoveredCents
        string temporalWorkflowId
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
        string status
    }
```

---

## 4. System Call Flows (Sequence Diagrams)

### 4.1 Disruption Webhook & Recovery Execution Flow

The sequence starts when a flight is cancelled or significantly delayed, prompting FlightAware to notify the Floyage system.

```mermaid
sequenceDiagram
    autonumber
    participant FA as FlightAware / GDS
    participant API as Fastify API Server
    participant DB as Postgres DB
    participant TC as Temporal Client
    participant TW as Temporal Worker (Orchestrator)
    participant EA as External APIs (Duffel/Twilio)

    FA->>API: POST /webhooks/flightaware { cancelled: Flight AA100 }
    API->>DB: Query confirmed passenger bookings for AA100
    DB-->>API: List of affected bookings & users
    
    loop Each Booking
        API->>DB: Create Disruption Record & Update Booking Status ("disrupted")
        API->>TC: triggerRecovery({ disruptionId, bookingId, userId })
        TC->>TW: Start Workflow: recoveryWorkflow (recovery-run-id)
        TW->>DB: Create RecoveryRun & initialize RecoverySteps (Pending)
        
        Note over TW, EA: Saga Phase 1: Sequential Rebooking
        TW->>DB: Update 'rebook_flight' step status (Running)
        TW->>EA: Call Duffel API (Search alternative flights & book order)
        EA-->>TW: Return Rebooked flight details (New Flight: AA104)
        TW->>DB: Save rebooked details & update step status (Success)

        Note over TW, EA: Saga Phase 2: Parallel Alerting
        par Hotel & Car Alerting
            TW->>DB: Update 'notify_hotel' step status (Running)
            TW->>EA: Call hotel notifier stub
        and Car rental Alerting
            TW->>DB: Update 'update_car_rental' step status (Running)
            TW->>EA: Call car rental notifier stub
        and User / Contacts Notifications
            TW->>DB: Update 'notify_contacts' step status (Running)
            TW->>EA: Call Twilio SMS Gateway (Send alert to traveler)
        end
        EA-->>TW: Confirm actions completed
        TW->>DB: Update respective step status (Success)

        Note over TW, EA: Saga Phase 3: Payout Filing (EU261 / Insurance)
        par EU261 Filing
            TW->>DB: Update 'file_eu261' step status (Running)
            TW->>EA: Lodge claims via EU261 package
        and Card Insurance Benefits
            TW->>DB: Update 'file_card_claim' step status (Running)
            TW->>EA: File claim with issuer credit card network
        end
        EA-->>TW: Return claim filing reference IDs
        TW->>DB: Update claim steps (Success/Completed)
        
        TW->>DB: Update RecoveryRun status (Completed)
    end
    API-->>FA: Return 200 OK (Processed disruption events)
```

### 4.2 NLP Travel Search Call Flow

This sequence demonstrates how a natural language request is resolved into parsed parameters and real-time flight deals.

```mermaid
sequenceDiagram
    autonumber
    participant Client as Next.js Web App
    participant API as Fastify API Server
    participant Ollama as Local Ollama (Gemma)
    
    Client->>API: POST /api/nlp-search { query: "Next Friday JFK to LAX for 2 business" }
    API->>Ollama: POST /api/chat { model: gemma4:12b, query }
    Note over Ollama: Parses relative dates &<br/>extracts IATA tags
    Ollama-->>API: Return JSON parameters
    API-->>Client: Send { ok: true, params }
    Note over Client: Client renders Search Ticket &<br/>Expedia-style Mock Flight Deals
```

---

## 5. Architectural Recommendations & Alternatives

As a Principal Software Engineer, I suggest the following refinements to scale the current architecture from a prototype to a global, production-grade flight recovery system.

### 5.1 Orchestration vs. Choreography
* **Current Choice**: Temporal Orchestration. This is **excellent** and highly recommended. Disruptions contain complex, multi-phase Sagas (e.g., flight booking must occur before notifying hotel/car; claiming EU261 compensation takes 60+ days). Choreography (event-driven message passing without a central director) would cause debugging nightmares for long-term claims.
* **Alternative/Enhancement**: Implement a hybrid system where **high-frequency alerts** (e.g., streaming webhook intake and logging) are routed through **Google Cloud Pub/Sub** or **Kafka** to handle massive burst traffic, and then handed off to Temporal to orchestrate the actual transactional recovery.

### 5.2 NLP Parsing Scalability
* **Current Choice**: Local Gemma via Ollama. 
* **Tradeoff**: Ollama running locally is a single point of failure (SPOF) and lacks concurrent execution scaling. LLM latency can take 5+ seconds.
* **Alternative**: Migrate to **Google Cloud Vertex AI (Gemini Flash)**. 
  - *Gemini Flash* provides sub-second latency, structured JSON schema enforcement, and cost-effective API pricing.
  - *Caching*: Implement **Redis Semantic Caching** for query strings. If a user types "flights from JFK to LHR next monday" multiple times, the parsed coordinates can be served directly from memory in <5ms without querying the LLM again.

### 5.3 Resilient External Integration (Circuit Breakers & Retries)
* **Current Choice**: Basic stubs.
* **Risk**: Disruptions happen during severe weather, causing flight APIs (Duffel) and notifications (Twilio) to experience peak demand, timeouts, or complete outages.
* **Alternative**:
  - Configure **Temporal Activity Rate Limits** to prevent exceeding Duffel/Twilio rate limits.
  - Wrap external API clients inside **Circuit Breakers** (using libraries like `opossum` or Envoy Gateway proxies) to fail-fast when third-party servers degrade, allowing the worker pool to focus on internal recovery processes and retry the failing external tasks later.

### 5.4 Database & Cache Layer Redesign
* **Current Choice**: Single-instance PostgreSQL.
* **Risk**: Booking tables grow rapidly (hundreds of millions of historical passenger segments). Webhook performance will degrade if it scans large indexes synchronously on Postgres.
* **Alternative**: 
  - Add **Redis** as a caching layer for active passenger flights.
  - Scale database storage using **Google Cloud Spanner** or **CockroachDB**. Spanner provides globally distributed consistency (vital for ticketing operations) and scales horizontally to millions of transactions per second.
  - Archive completed recovery runs and claim logs to a cold-storage document store (Bigtable / Firestore) once they are older than 90 days.
# Agent runtime

The Temporal recovery workflow hosts a bounded observe-decide-act loop. Domain context is loaded through an activity, planning remains pure and replay-safe, and every selected tool is executed through a retryable activity. The shared `@floyage/agent` package owns the planner contract, working-memory schema, tool names, trace events, duplicate-side-effect guard, and turn budget.

```text
FlightAware event -> RecoveryRun -> Temporal workflow
                                      |
                                      v
                              load live context
                                      |
                          +-----------v-----------+
                          | observe -> decide     |
                          |    ^          |       |
                          |    |          v       |
                          | tool result <- act    |
                          +-----------+-----------+
                                      |
                         complete / approval / partial
```

The API demo uses the same loop and planner with sandbox tool adapters, which makes the architecture testable without external booking, messaging, or claims credentials.
