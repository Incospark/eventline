# Eventline architecture

## Runtime boundaries

```mermaid
flowchart LR
    Browser[React client] -->|HTTP JSON and Bearer JWT| API[Express API]
    Browser -->|Bundled HTML CSS and WebP| UI[Vite build]
    API --> HTTP[Auth, validation and error handling]
    HTTP --> Booking[Booking and event transactions]
    HTTP --> Discovery[Event search and booking history]
    Booking --> Mongo[(MongoDB replica set)]
    Discovery --> Mongo
```

Vite serves the frontend during development. For same-origin delivery, `backend/src/delivery.js` serves the built UI and forwards `/api` requests to the Express application. `backend/src/server.js` owns configuration, database initialization, readiness, and server lifecycle. `backend/src/app.js` can be imported independently and tested with Supertest. [Deployment configuration](DEPLOYMENT.md)

`frontend/src/App.jsx` composes routes and guards. Pages use the shared Axios client and cancellable resource hook. The client restores a short-lived session in the same tab and drops it on expiration or a protected request returning `401`. Account and database state continue to be enforced on the API.

## Data relationships

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : owns
    EVENTS ||--o{ BOOKINGS : receives
    USERS {
        ObjectId id PK
        string email UK
        string role
        string passwordHash
    }
    EVENTS {
        ObjectId id PK
        string code UK
        datetime date
        int pricePaise
        int totalSeats
        int availableSeats
        boolean deleted
    }
    BOOKINGS {
        ObjectId id PK
        ObjectId user FK
        ObjectId event FK
        int tickets
        int ticketPricePaise
        int totalPricePaise
        string status
        string idempotencyKey
        string requestFingerprint
    }
```

The diagram uses descriptive aliases for prices and the password hash. The persisted model fields are `_id`, `password`, `price`, `ticketPrice`, and `totalPrice`. Event prices and booking totals are integer paise. Codes are unique and normalized to uppercase. Bookings preserve their original price and reference an event that can be soft-deleted. The partial unique index over `(user, idempotencyKey)` applies only to records with a key. [Mongoose source](../backend/src/models.js)

## Transaction and retry behavior

```mermaid
sequenceDiagram
    participant Client as Browser or API caller
    participant API as Express
    participant DB as MongoDB replica set
    Client->>API: Book event with quantity and optional key
    API->>DB: Start transaction and look up a supplied user-scoped key
    alt Existing key and same event and quantity
        DB-->>API: Existing booking
        API-->>Client: 200 with the existing booking
    else Existing key with a changed request
        API-->>Client: 409 conflict
    else New booking
        API->>DB: Conditionally decrement available seats
        API->>DB: Write booking with owner and price snapshot
        DB-->>API: Commit both writes
        API-->>Client: 201 with the new booking
    end
```

The seat update requires an active future event and sufficient inventory. The booking write stores the authenticated user and uses the event's current price. Failure aborts both writes. The driver can retry a transient transaction, and the database index resolves concurrent requests sharing a key. If a response is lost after commit, the same event, quantity, user, and key can return the existing booking without taking more seats.

Cancellation conditionally changes the authenticated owner's `confirmed` booking to `cancelled` and restores its seats while the event is active and upcoming. Both writes share a transaction. A repeated or ineligible cancellation returns `409`. The expected invariant is `availableSeats + confirmedBookedTickets = totalSeats`. Admin edits preserve booked inventory, and admins may soft-delete only when no seats are booked.

## Security and operational tradeoffs

- The API signs eight-hour HS256 tokens, requires expiration and a valid user ID, and loads the current account and role for each protected request. Registration creates customers only. bcrypt stores hashes with cost 12. The tab session improves reload behavior and remains readable by code running on the frontend origin.
- Route validation checks types, bounds, JSON objects, supported search parameters, and calendar dates. Existing business conflicts have stable messages. Library parser and database errors are classified and redacted before returning a response.
- Authentication has process-local IP quotas and a failed-login quota for the same IP and normalized identity. Same-origin delivery uses a restrictive content policy. Cross-origin calls require the configured frontend origin. The sign-out action clears the client session. Server-side immediate revocation and multi-instance throttle storage remain open.
- Discovery sorts by date and ID and uses offset pagination to keep the API simple and stable. The category index includes the full sort order. Literal case-insensitive matching preserves search semantics and can still examine many documents. The benchmark reports query-plan work on 6,000 synthetic records. [Benchmark source](../backend/scripts/benchmark-events.cjs)

## Verification design

Jest covers validation rules. Supertest and Node's test runner exercise the exported app with a single-node temporary MongoDB replica set. Booking tests check rollback, concurrent outcomes, and persisted inventory. Playwright uses isolated local fixtures for the UI and exercises the same API contracts. OpenAPI verification checks the schema and matches its operation list to Express. Coverage scopes, measured results, and open limitations are recorded in [project status](../PROJECT_STATUS.md). [OpenAPI contract](../backend/openapi.json)
