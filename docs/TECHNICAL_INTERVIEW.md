# Technical interview practice

## 30-second introduction

Eventline is a full-stack booking application. Users discover events, reserve tickets, and cancel eligible bookings. The main engineering challenge is keeping seat inventory correct across simultaneous bookings, missed responses, cancellations, and admin changes. MongoDB transactions and user-scoped idempotency keys protect those workflows.

## Two-minute project explanation

Eventline supports a customer journey from discovering an event to booking tickets and cancelling a reservation. Administrators create and update listings and adjust capacity. React handles the workflows, Express enforces the API contract, and MongoDB stores users, events, and bookings.

Suppose two customers try to book the final seat. The booking update only matches an active future event with sufficient seats, and the seat deduction and booking insert commit together. The cancellation path changes status and restores inventory in another transaction. Booking records store the price at purchase. If the browser loses a response, the client retries with the same idempotency key and the API looks up the booking for that user. A different request under the same key returns a conflict.

The tests exercise those paths on a real disposable replica set. Query-plan measurements also show how the ordered category index reduces work on discovery's first page. The deployment design keeps the built React app and API on one origin. Talk through one trade-off, such as tab-scoped JWT storage or process-local rate limits, and point reviewers to the coverage report and the reproducible demo.

## Three-minute walkthrough

1. Describe the React route, shared Axios client, Express request checks, and the database models.
2. Draw the booking and cancellation write sequences. Explain the last-seat race, rollback, retry, and the invariant.
3. Explain authenticated roles, rate limits, request validation, and the tradeoffs of tab-scoped JWT storage.
4. Show the isolated tests, category index measurement, and remaining limits on production claims.

## Five-minute live demo

Use the [hosted application](https://eventline-5okp.onrender.com) for public discovery and [hosted Swagger](https://eventline-5okp.onrender.com/api/docs/) for the API walkthrough. Run interactive booking and administration on the disposable local demo. On Render, the same Express service serves the React bundle and API, while MongoDB Atlas handles transactional data. Wake the service before the interview and keep the local demo available. [Three-minute version](INTERVIEW.md#three-minute-interview-demonstration)

| Time | Action |
| --- | --- |
| 0:00–0:50 | Open discovery, filter by category, and show a free listing. |
| 0:50–2:30 | Sign in as a synthetic customer, book two tickets, verify the seat count and reference, then cancel and verify restoration. |
| 2:30–3:45 | Sign in as the local administrator in a separate tab, edit a fixture event, and explain the confirmed-booking restrictions. |
| 3:45–5:00 | Open Swagger. Show the lost-response test and the persisted inventory assertion. Prepare its local run before the interview. |

## Ten-minute architecture walkthrough

| Time | Explain and show |
| --- | --- |
| 0:00–1:30 | Trace a discovery request from the React route and Axios client to Express and the ordered MongoDB query. Show the model relationships. |
| 1:30–3:00 | Follow login from the bcrypt comparison to a signed token, then show current-role checking and booking ownership in the API. Discuss tab storage and per-process limits. |
| 3:00–5:00 | Walk through the seat precondition, transactional insert, price snapshot, confirmed-status cancellation, and admin write checks. Predict the outcome of the local last-seat contention test before showing it. |
| 5:00–6:30 | Follow a simulated lost response through the Playwright test. Show the user-scoped partial unique index and explain the difference between same-request replay and a changed-request conflict. |
| 6:30–8:00 | Compare category and literal search plans. Explain why the full-source coverage report and the `app.js` threshold have different denominators. |
| 8:00–10:00 | Draw the same-origin deployment behind HTTPS, Atlas replica set, database-name guard, and readiness check. Explain what remains to verify on hosted infrastructure and during failover. |

For reproducible race and retry demonstrations, use the exact commands in the [live walkthrough](INTERVIEW.md#demo-walkthrough) against disposable data.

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
