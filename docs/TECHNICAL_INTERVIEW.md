# Technical interview practice

## 30-second introduction

Eventline is a full-stack booking application. Users discover events, reserve tickets, and cancel eligible bookings. The main engineering challenge is keeping seat inventory correct across simultaneous bookings, missed responses, cancellations, and admin changes. MongoDB transactions and user-scoped idempotency keys protect those workflows.

## 60-second introduction

Eventline uses React, Express, and MongoDB. The API validates requests, checks the authenticated user’s permissions, and uses an atomic conditional inventory update inside a transaction. It stores a price snapshot with each booking and uses a scoped idempotency key for safe retries. Playwright drives the browser against an isolated MongoDB replica set. The repository includes a reproducible demo, the API contract, and measured verification results.

## Three-minute walkthrough

1. Describe the React route, shared Axios client, Express request checks, and the database models.
2. Draw the booking and cancellation write sequences. Explain the last-seat race, rollback, retry, and the invariant.
3. Explain authenticated roles, rate limits, request validation, and the tradeoffs of tab-scoped JWT storage.
4. Show the isolated tests, category index measurement, and remaining limits on production claims.

## Five-minute live demo

1. Open discovery. Filter by category and show a free listing.
2. Sign in as a synthetic customer, book two tickets, verify the seat count and reference, and cancel.
3. Sign in as the local admin, edit a fixture event, and explain why confirmed bookings constrain changes.
4. Open Swagger and demonstrate the lost-response regression and its inventory assertion.

[Demo setup](../README.md) · [Architecture](ARCHITECTURE.md) · [Verified evidence](../PROJECT_STATUS.md) · [Deployment](DEPLOYMENT.md)

## Architecture and HTTP

[Application shell](../frontend/src/App.jsx) · [Shared session and API state](../frontend/src/context/AppContext.jsx) · [Express routes](../backend/src/app.js) · [OpenAPI document](../backend/openapi.json)

**What does Eventline do?**

React provides discovery and account workflows, Express enforces the API contract, and MongoDB stores inventory and reservations.

**How is the React code organized?**

App.jsx composes routing and the shell. Pages own workflows, components render shared UI, and services own Axios and browser sessions.

**What does a protected request do?**

Express parses the request, verifies the Bearer token, loads the current MongoDB user, and applies role and ownership checks before writes.

**Why export the Express app separately?**

Supertest can exercise the same middleware without starting the production listener or loading its environment file.

**How are request failures presented?**

The API returns JSON with a message. Axios and the application context turn that message into visible feedback.

**How do SPA deep links work?**

Production delivery serves the HTML entry for browser routes and forwards API paths to Express. Missing asset requests retain their 404.

**What owns search state?**

EventsPage owns the filter and page state. useResource aborts superseded reads so old responses cannot overwrite a new search.

**Why use integer paise?**

Integer minor units avoid arithmetic drift. The browser converts rupees for display and sends integer values to the API.

**What makes the OpenAPI document useful?**

It specifies status codes and shapes. Integration tests validate it and compare operations with registered Express routes.

**How is the browser UI served?**

Vite serves it during development and emits hashed production assets. Express can serve that output and the API from the same origin.

## Data, transactions and concurrency

[MongoDB models and indexes](../backend/src/models.js) · [Transaction and relationship diagrams](ARCHITECTURE.md) · [Booking integration tests](../backend/tests/bookings.integration.cjs) · [Concurrency integration tests](../backend/tests/concurrency.integration.cjs)

**What are the collections?**

Users, events, and bookings. Booking references a user and event and holds quantity, status, and a price snapshot.

**What is the seat invariant?**

Available seats plus the total quantity of confirmed bookings equals event capacity.

**How is the last seat protected?**

The event update includes a sufficient-availability predicate and atomically decrements within the booking transaction.

**What if booking insertion fails?**

The transaction aborts and rolls back the decrement.

**What if the event cannot be updated during cancellation?**

The transaction rejects the request and rolls back the change from confirmed to cancelled.

**What prevents cancellation twice?**

The status update only matches a confirmed booking belonging to the requester.

**How does the server pick a price?**

It derives the unit price from the event in the transaction and stores both unit and total amounts.

**What happens when an admin changes the price?**

Existing bookings retain their snapshots. Subsequent bookings use the updated event price.

**How do seat increases preserve inventory?**

The database increments capacity and available seats together with a maximum-capacity condition.

**Can an admin delete a booked event?**

Deletion is conditional on no confirmed seats. A cancelled booking can remain in history after soft deletion.

**What happens if an admin tries to move a booked event?**

An update that changes its date is rejected when there are confirmed reservations.

**Why test with a replica set?**

The booking and cancellation paths rely on transactions. An isolated replica exercises the same driver transaction API.

**Which transient failures get retried?**

The transaction helper uses driver withTransaction behavior. The test suite injects a labelled transient failure and checks that the final state is correct.

**Are all races proven safe?**

The suite shows outcomes for specific competing operations on a single-node replica. Cluster failover and all possible interleavings remain unverified.

**Does the app persist seat numbers?**

Inventory is a count. A reservation stores the number of tickets rather than assigning individual seats.

## Idempotency, authentication and security

[API middleware and booking routes](../backend/src/app.js) · [Idempotency tests](../backend/tests/idempotency.integration.cjs) · [Authorization tests](../backend/tests/authorization.integration.cjs) · [Security tests](../backend/tests/security.integration.cjs)

**What happens if a booking response is lost?**

A retry with the same authenticated user, key, event, and quantity returns the already persisted booking.

**When does reusing a key fail?**

A different request under an existing per-user key returns 409.

**Why build a partial unique index?**

Uniqueness applies to keyed bookings, and unkeyed existing clients can still book.

**Does a failed transaction consume a key?**

A rolled-back booking leaves no persisted key, so the caller can retry it.

**What happens if an existing booking was cancelled?**

Replay returns that stored booking with its current cancelled status and does not open a reservation.

**Why have both a UI submit guard and an API key?**

The UI guard handles overlapping local clicks. The server-side key independently protects retries and competing calls.

**Where does the key live on the frontend?**

The booking page keeps the retry key in component memory for the same pending request. A reload loses that UI bookkeeping.

**What makes a JWT acceptable?**

The signature must verify under HS256, the subject must be a valid MongoDB user identifier, and the token must have a valid expiration.

**Can a token grant admin access by claiming a role?**

The API reloads the account and enforces its database role.

**How are passwords handled?**

bcrypt stores a hash with work factor 12. The registration validator checks minimum length and bcrypt’s 72-byte limit.

**What limits sign-in abuse?**

Process-local quotas apply per IP and to repeated failed logins for a normalized identity and IP.

**Does sign-out revoke a JWT?**

Sign-out clears the tab’s session state. The server still accepts an otherwise valid token until it expires or signing configuration changes.

**Why does CSRF differ from a cookie session?**

The client explicitly supplies an Authorization header. Eventline does not authenticate API requests with ambient cookies.

**How is XSS exposure reduced?**

React renders event fields as text, and same-origin delivery sets a content policy. Browser scripts running on the frontend origin can still access its tab storage.

**How are errors sanitized?**

Structured parser and database errors receive controlled public messages. Unexpected responses omit implementation details.

## Performance, verification and delivery

[Query benchmark](../backend/scripts/benchmark-events.cjs) · [Temporary database setup](../backend/tests/setup.js) · [Browser journeys](../frontend/e2e/eventline.spec.js) · [Production entry point](../backend/src/server.js) · [CI workflow](../.github/workflows/ci.yml)

**Which sort does discovery use?**

Upcoming results sort by event date and identifier so pagination has a deterministic order.

**What changed in the category index?**

It includes the identifier after date, which lets the query return the required ordering directly from that index.

**What did the query-plan measurement show?**

On 6,000 synthetic events, the category first page went from 995 examined documents to 20. That measures query work, not production latency.

**Where can search still get expensive?**

Literal case-insensitive substring matching can inspect many results, and deep offsets still traverse index keys.

**Why retain offset pagination?**

It is simple to integrate and supports the existing page API. A cursor contract would make sense if measured deep-offset traffic warranted it.

**How do you keep the tests away from Atlas?**

The harness creates a temporary local MongoDB replica set. Browser fixtures launch a separate loopback web application.

**How is a browser retry tested?**

Playwright lets the first response commit through the real API, drops that response in the page, then observes the replay and inventory.

**What does the coverage gate enforce?**

The native Node.js runner gates app.js at 99% line and 95% branch coverage. The full source report has a different denominator.

**How do you verify accessibility?**

The browser suite checks reflow, keyboard focus, reduced motion, and selected axe rules. Native screen-reader behavior remains a separate check.

**How does production startup handle readiness?**

It connects Mongoose, initializes the model indexes, then starts the HTTP listener. Health reports the driver connection state.

**What happens on server shutdown?**

The listener stops accepting new connections, drains active requests with a timeout, and disconnects MongoDB.

**How would you deploy on one instance?**

Build with the default relative API URL, set the required server configuration, serve the bundled frontend from Express, and terminate HTTPS at a trusted proxy.

**What is needed for multiple instances?**

Share rate-limit state and verify the topology, forwarded-header policy, failover, and monitoring.

**What does CI exercise?**

Locked installs, production dependency audits, backend coverage, the frontend build and unit suite, and isolated Chromium scenarios.

**How should you describe your contribution?**

Use the actual Git history and identify which parts were AI-assisted. Describe implementation decisions and verified results without claiming authorship you cannot support.
