# Eventline project status

## Current checkpoint

**Local submission verification is complete.** Steps 17.9.5.4–17.9.8 and Steps 18–32 are complete within the authorized local scope. Steps 1–16, 17.1–17.8, 17.9.1–17.9.4, and 17.9.5.1–17.9.5.3 were recorded as complete in the handover history. Publication, hosted checks, and original assessment review are outstanding outside that scope.

| Repository item | State |
| --- | --- |
| Project and Git root | `C:\Programs\WebDev\hackerthons\event-ticket-booking` |
| Development branch | `codex-development` |
| Recovery branch | `main` at `15fdf92d12ca2aacaa31e35ed33435555684505a` |
| Remote | None configured at handover |
| Parent repository | `C:\Programs\WebDev` is outside Eventline's working scope |
| Remaining work | [Development roadmap](DEVELOPMENT_ROADMAP.md) |

## Architecture and implemented behavior

| Area | Current implementation |
| --- | --- |
| API entry points | `backend/src/server.js` loads configuration, connects MongoDB, initializes Mongoose models, and starts the API. `backend/src/app.js` exports the Express app independently of server startup. `rules.js` provides shared validation and `seed.js` creates administrator accounts. |
| Backend stack | Node.js, CommonJS JavaScript, Express, Mongoose, MongoDB, `jsonwebtoken`, bcryptjs, CORS, and dotenv. The local API defaults to port `5000` under `/api`. |
| Frontend stack | React, Vite, React Router, Axios, Tailwind, and custom CSS. `frontend/src/main.jsx` mounts `App.jsx`. Route pages, shared components, session context, the Axios client, and formatting utilities live in separate modules under `frontend/src`. Vite's documented development URL is `http://localhost:5173`. The frontend uses `VITE_API_URL` to override the API origin and path. |
| Authentication and authorization | Registration creates regular users and hashes passwords with bcrypt cost 12. Login returns an eight-hour HS256 access token. Protected requests verify a Bearer token with a valid user ID and expiration, then reload the user and role from MongoDB. Administrator routes enforce the database role. Booking history and cancellation enforce ownership, and write handlers select allowed fields. |
| Discovery and administration | The public list and search support name, venue, category, dates, price, and pagination. Results sort by date and ID. Admins can create and update events, add seats, and soft-delete events when no seats are booked. Updates preserve booked seat counts and disallow date changes while seats are booked. |
| Booking and cancellation | Booking atomically deducts inventory in a transaction and saves the authenticated owner's booking with a price snapshot. An optional user-scoped idempotency key protects booking retries. Cancellation conditionally changes the owner's confirmed booking to cancelled and restores seats in the same transaction. Unavailable events and repeated or cross-account cancellations are rejected. Failure rolls back both changes. |
| HTTP and validation | Public health reports `200` when Mongoose is connected and `503` otherwise. The app enforces a 32 KB JSON body limit, checks content type for nonempty request bodies, validates query keys and values, rejects reversed ranges, escapes search terms, and uses a shared JSON error handler. |

### Data and invariants

- `users` stores a unique normalized email, name, password hash excluded from ordinary queries, and `user` or `admin` role.
- `events` stores a unique uppercase code, name, venue, category, date, integer price in paise, total and available seats, and a soft-delete flag. Supported categories are Concert, Conference, Sports, Theatre, and Other.
- `bookings` references one user and one event and stores quantity, original per-ticket and total prices in paise, and `confirmed` or `cancelled` status. A user or an event may have many bookings. Booking history populates event details while preserving booked prices.
- Maintain `availableSeats + confirmedBookedTickets = totalSeats`, with `0 <= availableSeats <= totalSeats`. Derive booking ownership and prices on the server. MongoDB transactions require a replica set.
- The handover names `event_ticket_booking` as the existing Atlas application database. Its live state was outside this review. Automated integration tests use a local replica set and the separate `eventline_test` database.

### API contract at handover

| Access | Endpoints |
| --- | --- |
| Public | `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/events`, `GET /api/events/search`, `GET /api/events/:id` |
| Signed-in user | `POST /api/events/:id/book`, `GET /api/bookings/me`, `POST /api/bookings/:id/cancel` (owner only) |
| Administrator | `POST /api/events`, `PUT /api/events/:id`, `DELETE /api/events/:id`, `POST /api/events/:id/add-seats` |

## Test baseline and evidence

The final clean-snapshot run passed **371 backend cases** at Step 32. The handover reported a prior full run of **260 passing tests across 40 suites**. The initial 30-case error run in this workspace reproduced the handover's **26 passing and four failing** result before the fix.

| Test file under `backend/tests/` | Cases |
| --- | ---: |
| `rules.test.js` | 56 |
| `database.integration.cjs` | 4 |
| `auth.integration.cjs` | 33 |
| `events.integration.cjs` | 51 |
| `bookings.integration.cjs` | 46 |
| `concurrency.integration.cjs` | 7 |
| `idempotency.integration.cjs` | 10 |
| `security.integration.cjs` | 5 |
| `openapi.integration.cjs` | 4 |
| `delivery.integration.cjs` | 3 |
| `authorization.integration.cjs` | 47 |
| `validation.integration.cjs` | 61 |
| `health.integration.cjs` | 12 |
| `errors.integration.cjs` | 32 |

Jest runs the unit tests. The Node.js test runner and Supertest exercise the exported Express app. `backend/tests/setup.js` creates a single-node WiredTiger replica set and scopes database cleanup to the connected local `eventline_test` database. Backend commands include `npm run test:unit`, `npm run test:integration`, `npm test`, and `npm run test:coverage`. Run them from `backend` when implementation is authorized.

### Error response contract

The four assertions in [backend/tests/errors.integration.cjs](backend/tests/errors.integration.cjs) now pass. The handler classifies parser failures by structured metadata and Mongoose failures by type, returning a stable public message for each.

| Error classification | HTTP status | Required `message` |
| --- | ---: | --- |
| Malformed JSON body | 400 | `Malformed JSON request body` |
| Request body exceeds the parser limit | 413 | `Request body exceeds the allowed size` |
| Mongoose cast failure for a resource identifier | 400 | `Invalid resource identifier` |
| Mongoose model validation failure | 400 | `Invalid data` |

The regression also verified duplicate-record, authentication, authorization, business conflict, and generic `500` responses against local replica sets.

### Historical coverage

These measurements precede the latest additions and come from the handover. The earlier integration coverage scope included test files and omitted some production entry points. The separate production-only measurement below replaces it for current verification.

| File | Line | Branch | Function |
| --- | ---: | ---: | ---: |
| `app.js` | 99.77% | 95.92% | 100% |
| `models.js` | 100% | 100% | 100% |
| `rules.js` | 94.84% | 85.71% | 100% |

### Production-only coverage

From `backend`, `npm run test:coverage` runs Jest and Node.js coverage separately. Jest collects only `src/**/*.js`, including unvisited source. The validation unit suite reports **100% line, branch, and function coverage for `rules.js`**. The Node.js integration report includes only loaded files matching `src/**/*.js`, excluding tests, fixtures, and dependencies. At 17.9.6 the three listed files were the only measured integration sources. Later security and delivery tests reached additional source modules and the two entry points. The reports use separate denominators and are not merged.

| Integration report (17.9.6) | Line | Branch | Function |
| --- | ---: | ---: | ---: |
| `src/app.js` | 99.77% | 98.82% | 100% |
| `src/models.js` | 100% | 100% | 100% |
| `src/rules.js` | 95.03% | 86.11% | 100% |
| All three loaded source files | 99.28% | 96.62% | 100% |

| Integration report (Step 30) | Line | Branch | Function |
| --- | ---: | ---: | ---: |
| `src/app.js` | 99.59% | 98.58% | 100% |
| `src/delivery.js` | 92.68% | 100% | 75% |
| `src/models.js` | 100% | 100% | 100% |
| `src/rules.js` | 95.06% | 90.24% | 100% |
| `src/security.js` | 100% | 100% | 100% |
| `src/seed.js` | 58.54% | 50% | 50% |
| `src/server.js` | 44.07% | 28.57% | 20% |
| All seven loaded source files | 96.11% | 94.95% | 90.16% |

## Known limitations and discrepancies

- Automated tests use a temporary local replica set. Node.js 24 is the supported line. Verification used Node.js 24.13.1 and npm 11.1.0. Hosted Linux CI execution remains pending.
- The frontend persists the short-lived Bearer session in same-tab session storage. The token is accessible to scripts running on the frontend origin. The admin screen pages through upcoming events using the public API. Accessibility verification used Chromium's accessibility tree, keyboard walkthroughs, and axe-core. Native screen-reader and additional browser checks remain outstanding.
- Login and registration quotas are local to each API process. The deployment can configure an explicit trusted-proxy list, and multi-instance deployment needs shared throttling. Sign-out clears the frontend token and the server continues to enforce its eight-hour expiration and current database permissions. Server-side token revocation, MFA, and centralized authentication telemetry remain outside the current implementation. The established duplicate-registration `409` remains observable.
- The latest production audits reported zero findings. The backend development audit reported 18 moderate dependency entries associated with the Jest and minimatch tree. The published Jest version was already installed and the audit proposed a downgrade with a breaking-change flag. This development-only finding remains open. [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)
- The original assessment specification and historical runner output were unavailable in the repository inspection. Test counts were checked against source. Pass counts and coverage percentages above remain historical. The Atlas database name is supplied context, with no live database verification in this handover.

## Latest execution results

### Step 17.9.5.4 — Global error handler hardening

- `backend/src/app.js` and `backend/src/rules.js` now distinguish trusted application responses, one scoped JSON parser, typed MongoDB and Mongoose failures, and unexpected errors. Unexpected responses and logs omit request data and exception diagnostics. Existing test assertions were preserved.
- `node --test --test-concurrency=1 tests/errors.integration.cjs` passed 30 of 30 cases after the change, with zero failures, skips, or cancellations. `npm test` passed 8 Jest cases and 282 integration cases. The npm CLI recorded exit 0 for both runners and the parent command; the PowerShell wrapper returned 1 while capturing the first npm update notice. Node.js 24.13.1 and isolated MongoDB 8.3.16 were used. Coverage was outside this verification.
- Git checkpoint `4396c97`. Next was 17.9.5.5.

### Step 17.9.5.5 — Expanded validation unit testing

- Added 47 tests in `backend/tests/rules.test.js` for integer and decimal-query boundaries, invalid numeric representations, text normalization and length, leap-year and calendar rules, invalid time components, timezone offsets, and propagation of the public message and status. The previous eight cases were retained.
- `npm run test:unit` passed all 55 tests on Node.js 24.13.1, with zero failures or skips. The backend suite now contains 337 cases. The isolated integration regression is tracked separately. No coverage or performance changes were evaluated in this milestone.
- Git checkpoint `b47b8f6`. Next was 17.9.5.6.

### Step 17.9.5.6 — Error response verification

- Added two cases in `backend/tests/errors.integration.cjs` for non-identifier cast errors and for unexpected errors carrying a client status. The latter verifies both the generic response and the redacted server log. Reviewed existing assertions for auth, duplicate records, conflicts, rollback, and recovery.
- `node --test --test-concurrency=1 tests/errors.integration.cjs tests/validation.integration.cjs tests/bookings.integration.cjs` passed all 137 tests with zero failures, skips, or cancellations on Node.js 24.13.1 with isolated replica sets. No performance changes were made.
- Git checkpoint `24dd42a`. Next was 17.9.5.7.

### Step 17.9.5.7 — Complete regression testing

- `npm test` exited successfully with **55 Jest unit tests and 284 integration tests passing**, with zero failures, skips, and cancellations. The integration runner reported 44 suites. Node.js 24.13.1 and isolated MongoDB 8.3.16 were used.
- This milestone verifies the combined error-handling and validation changes without additional code or tests. Coverage measurement follows in 17.9.6.
- Git checkpoint `d9299ec`. Next was 17.9.6.

### Step 17.9.6 — Production-only coverage reporting

- Updated `backend/package.json` to scope native test coverage to production source. Confirmed that only `app.js`, `models.js`, and `rules.js` appear in the integration report. No tests were added for this reporting change.
- `npm run test:coverage` passed 55 unit and 284 integration tests with zero failures, skips, or cancellations on Node.js 24.13.1. Coverage scopes, entry-point limits, and actual results are documented above. This run measured coverage without a gate.
- Git checkpoint `7ec38b2`. Next was 17.9.7.

### Step 17.9.7 — Automated coverage thresholds

- Added `npm run test:coverage:gate` in `backend/package.json`. The native runner enforces at least 99% line and 95% branch coverage for `src/app.js` through the complete integration suite.
- The gate passed with 284 tests, 99.77% application line coverage, and 98.82% branch coverage. A health-only run against the same gate passed its 12 tests and correctly exited 1 for insufficient line and branch coverage (33.52% and 53.85%). No changes to tests or production behavior were necessary for the gate.
- Git checkpoint `7ff10f4`. Next was 17.9.8.

### Step 17.9.8 — Final backend testing regression

- Ran `npm test`, `npm run test:coverage`, and `npm run test:coverage:gate` on Node.js 24.13.1 with isolated MongoDB 8.3.16. All three exited 0. The regression and reporting commands each passed 55 unit and 284 integration cases. The application gate passed all 284 integration cases. All runs had zero failures, skips, and cancellations.
- The application gate measured 99.77% line coverage and 98.82% branch coverage. The production report's entry-point limits are documented above. This checkpoint records verification only and adds no new tests or application changes.
- Git checkpoint `30c5a45`. Next was Step 18.

### Step 18 — Advanced concurrency and race-condition testing

- Added seven cases in `backend/tests/concurrency.integration.cjs`. All seven passed in each of three consecutive isolated runs. `npm test` then passed 55 unit and 291 integration tests with zero failures, skips, or cancellations.
- Each targeted run admitted one of eight last-seat requests and two of four simultaneous two-ticket requests against five seats. One of four same-booking cancellation requests succeeded. Both requests cancelling separate bookings succeeded. In the mixed races, the cancellation succeeded and the competing booking conflicted, while the booking against a competing capacity reduction succeeded and the admin update conflicted.
- The assertions verify consistent persisted inventory in either valid mixed-race ordering. The retry test injected one transient write conflict after reserving seats and observed two transaction attempts, one persisted booking, and one deduction. These are scenario-level correctness results from a single-node replica set. Throughput, multi-node failover, and other interleavings were outside the test scope.
- Verification used `node --test --test-concurrency=1 tests/concurrency.integration.cjs` three times and `npm test`, on Node.js 24.13.1 and isolated MongoDB 8.3.16. The change was test-only. Git checkpoint `87ffb2e`. Next was Step 19.

### Step 19 — Idempotency and duplicate booking prevention

- Added optional user-scoped keys and request fingerprints in `backend/src/app.js` and `backend/src/models.js`. A partial unique index covers keyed bookings while allowing unkeyed records. The transaction checks for replay before reserving seats and aborts the losing write on a key conflict. `README.md` records the `201`/`200`/`409` contract and retry behavior.
- `frontend/src/main.jsx` guards in-flight submissions and reuses the key on a retry of the same request in the mounted detail view. The frontend production build passed. Browser access was unavailable during the attempted live smoke check, so browser-side behavior remains to be verified in Step 29. The API tests cover retry after a successful commit, conflicts and rollback, and retry after an unsuccessful transaction.
- Added ten cases in `backend/tests/idempotency.integration.cjs`. The targeted suite passed 10 of 10, `npm test` passed 55 unit and 301 integration tests, and `npm run test:coverage:gate` passed with 99.57% application line coverage and 98.98% branch coverage. All tests in those runs had zero failures, skips, and cancellations. Backend verification used Node.js 24.13.1 and isolated MongoDB 8.3.16. There was no production index rollout or performance measurement.
- Git checkpoint `1d23f01`. Next was Step 20.

### Step 20 — Backend security hardening

- `backend/src/security.js` and `app.js` implement a five-minute window with 25 login requests per IP, eight failed logins per normalized identity and IP, and 30 registrations per IP. Login runs a bcrypt comparison for both missing and existing accounts with string passwords and retains the generic credential response. CORS allows only the configured browser origin, and API responses carry no-store and browser hardening headers. Server and seed entry points emit safe configuration errors. Existing JWT, authorization, ownership, numeric/text validation, query allowlisting, and error redaction were reviewed. [OWASP Authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) · [Express security guidance](https://expressjs.com/advanced/best-practice-security/)
- Added `express-rate-limit` 8.7.6 and upgraded `react-router-dom` to 7.18.7 to clear the affected router dependency. Package manifests and lockfiles record the changes. Both production audits and the full frontend audit reported zero findings. The full backend audit still reports the development-only issue above. The frontend production build passed with bundler warnings about ignored upstream React client directives. [React Router advisory](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) · [Rate-limit store behavior](https://express-rate-limit.mintlify.app/reference/stores)
- Added five cases in `backend/tests/security.integration.cjs` for CORS, headers, credential handling, rate limits, and redacted entry-point logs. The targeted security, auth, authorization, and errors run passed 117 cases. `npm test` passed 55 unit and 306 integration cases. `npm run test:coverage:gate` passed with 99.58% application line coverage and 99.01% branch coverage. No failures, skips, or cancellations were reported. Measurements used Node.js 24.13.1 and isolated MongoDB 8.3.16.
- Git checkpoint `95a26cd`. Next was Step 21.

### Step 21 — Comprehensive API validation review

- Reviewed validation, auth precedence, route identifiers, and business conflicts across the documented operations. `backend/src/app.js` now applies a JSON-object requirement to the six routes that consume fields. `backend/src/rules.js` interprets zone-free timestamps as UTC, while explicit offsets and inclusive UTC date-only search behavior are preserved. `README.md` records those choices and the listing query contract. Unknown routes and existing business conflict statuses are preserved.
- The frontend now labels UTC date filters and accepts decimal rupee inputs. `frontend/src/event-filters.js` serializes integer paise and preserves date-only values. The admin form continues converting local input to a UTC timestamp before submission.
- Added one backend unit case, two validation integration cases, and the first frontend request contract test. With `TZ=Asia/Kolkata`, the targeted validation run passed 61 tests and `npm test` passed 56 unit and 308 integration cases. Frontend `npm test` passed one case and `npm run build` passed. There were zero failures, skips, or cancellations. Coverage was last measured at Step 20.
- Git checkpoint `babb677`. Next was Step 22.

### Step 22 — Database optimization and performance

- Added `_id` to the category event index after comparing the original index and its candidate with `npm run benchmark:events`. The reproducible script at `backend/scripts/benchmark-events.cjs` compares ordered pages on the same 6,000-event dataset. It verifies identical returned IDs and ordering and reports MongoDB `executionStats`. The API query shape and projections are unchanged.
- The first category page examined 995 keys and documents with the original index and 20 with the ordered index. Offset 180 changed from 995 keys and documents to 200 keys and 20 documents. The ordered plans avoided a blocking sort. Both benchmark runs produced those counts on isolated MongoDB 8.3.16. The measured case-insensitive name search still examined 4,088 documents to return 20 results. Deep offset pagination still advances through index keys.
- Reviewed list projections and booking transaction work. Event responses retain their existing document fields. Booking transactions use the inventory update and booking write, with an indexed lookup for keyed requests. The measurements describe query-plan work on this dataset. Request latency, transaction latency, production behavior, and alternate search infrastructure were outside these measurements. Existing Atlas indexes were untouched.
- Ran the database, events, bookings, concurrency, and idempotency tests with the native runner. All 118 passed with zero failures, skips, or cancellations. The benchmark additionally asserts that the index preserves page data and order. Git checkpoint `1a56ac2`. Next was Step 23.

### Step 23 — Swagger/OpenAPI documentation

- Added the OpenAPI 3.0 specification at `backend/openapi.json` for all 13 application operations and documented request and response schemas, authentication, error statuses, filtering, pagination, and the booking lifecycle. The app serves the spec at `/api/openapi.json` and locally hosted Swagger UI at `/api/docs/`. The UI uses neither persistent authorization nor a remote validator. [OpenAPI specification](https://spec.openapis.org/oas/v3.0.4.html) · [Swagger UI Express](https://github.com/scottie1984/swagger-ui-express)
- Added four contract tests in `backend/tests/openapi.integration.cjs`. They validate the schema with external references disabled, compare it to the registered Express operations, verify the documentation HTML and configuration, and check representative API responses on an isolated replica set. The targeted run passed all four. `npm test` passed 56 unit and 312 integration cases without failures, skips, or cancellations.
- `npm run test:coverage:gate` passed with 99.58% application line coverage and 99.05% branch coverage. The backend production audit reported zero findings after adding `swagger-ui-express`, and the development audit retained the previously documented 18 moderate entries after adding `@apidevtools/swagger-parser`. The docs were tested over HTTP locally.
- Git checkpoint `248e372`. Next was Step 24.

### Step 24 — Advanced frontend architecture

- Split the React entry point into the application shell, route pages, shared navigation and loading UI, a render error boundary, session context and hook, an Axios service, and formatting utilities. The existing route URLs, API calls, inventory behavior, and visual styling were retained.
- Frontend `npm test` passed its request contract case, and `npm run build` passed. An isolated Playwright smoke run with existing Chromium visited every app route and verified registration, login, discovery, event details, booking, history, cancellation, admin denial and editing, and the fallback page. Simulating a lost response after a successful booking confirmed that the retry reused the same key, returned the persisted booking, and deducted inventory once. The permanent browser suite remains Step 29.
- Verification used disposable fixtures and a temporary local replica set. Git checkpoint `740c69d`. Next was Step 25.

### Step 25 — Advanced frontend functionality

- Added same-tab session restoration, expiry handling on the client and on protected API `401` responses, route guards with internal return paths, network timeout handling, cancellable reads, and retry, loading, and empty states. The API still enforces user roles, token validity, and booking ownership. Discovery uses the response page size, and the admin list now supports pagination.
- Updated auth, booking, cancellation, and admin actions to guard in-flight submissions. Booking preserves the idempotency key for an uncertain retry in the mounted detail page. Admin edits preserve the original event timestamp if the displayed date field is unchanged. These changes are in `frontend/src` and add two session tests in `frontend/tests/session.test.js`.
- Frontend `npm test` passed all three cases and `npm run build` passed. An isolated Playwright/Chromium smoke run verified the core flows, simulated a lost booking response, restored the session after reload, handled a protected `401`, and exercised admin pagination, editing, seat increases, and deletion. Backend production code was untouched. Git checkpoint `5514997`. Next was Step 26.

### Step 26 — Ultra-premium UI/UX redesign

- Rebuilt the presentation of discovery, event details and ticket checkout, authentication, booking history, and event administration using a local Manrope font, a shared color and spacing system, and original Eventline branding. Added a shared event card, functional category chips, and a compact advanced filter panel. The existing API and workflows are preserved.
- Four original ImageGen assets were encoded as WebP for the application. The sources, workspace paths, and prompts are recorded in [frontend/DESIGN.md](frontend/DESIGN.md).
- Frontend `npm test` passed three cases and `npm run build` passed. Isolated Chromium smoke checks exercised category filtering, customer flows, a lost-response booking retry, session restoration, and admin workflows. Rendered discovery at 390, 820, and 1,440 pixels and reviewed screenshots of discovery, detail, authentication, bookings, and administration. Testing used disposable fixtures. Formal accessibility and browser suites follow.
- Git checkpoint `b44717e`. Next was Step 27.

### Step 27 — Advanced animations and micro-interactions

- Added short navigation and notice transitions, hover feedback for pointer devices, and discovery skeletons. Success and error notices have distinct visual and live-region treatment. The route, notice, and skeleton motion is limited to the browser's `no-preference` setting.
- Chromium verified a delayed discovery response with three visible loading placeholders, working keyboard navigation, and the intended animation names. The same flow with reduced motion reported `none` for route and skeleton animation. Chromium DevTools performance metrics were available during the interaction. These checks do not establish device-wide frame timing.
- Frontend `npm test` passed all three cases, `npm run build` passed, and the isolated browser workflow smoke passed. The motion checks were browser smoke checks and add no permanent test files at this checkpoint. Git checkpoint `0c29591`. Next was Step 28.

### Step 28 — Responsive design and accessibility

- Added route titles, programmatic focus on client navigation, persistent live regions, distinct action names, larger navigation and filter targets, and stronger control and focus indicators. [W3C target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) · [W3C non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) · [W3C visible focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)
- Chromium discovery reflow had no horizontal overflow at 320, 390, 820, 1,024, and 1,440 CSS pixels. Keyboard checks verified the skip link and route focus. Chromium's accessibility tree exposed distinct event links and page headings. Axe-core reported zero violations for the enabled WCAG A/AA rules across six scanned states covering discovery, authentication, booking, history, and administration. Native screen-reader and cross-browser checks remain outstanding. These results do not certify WCAG conformance.
- Frontend `npm test` passed three cases, `npm run build` passed, and the core browser workflow smoke passed on isolated fixtures. Git checkpoint `4187966`. Next was Step 29.

### Step 29 — End-to-end testing

- Added a six-case Playwright suite, configuration, and isolated app launcher under `frontend/e2e` and `frontend/playwright.config.js`. It binds to loopback, refuses an existing web server, and starts a disposable MongoDB replica set through the backend test setup. Cases cover mobile discovery and filters, keyboard and motion behavior, registration, login, booking, cancellation, a lost booking response, expiry, admin CRUD, failed search, and automated accessibility checks. [Playwright local server configuration](https://playwright.dev/docs/test-webserver)
- The first run caught an interceptor registration race on reload into a protected route. `AppContext.jsx` now installs the interceptor before child read effects; the original assertion remains in the browser suite. `npm run test:e2e -- --repeat-each=2` passed all 12 executions after the fix with Chromium. No real accounts or data were used.
- Backend `npm test` passed all 368 cases, frontend `npm test` passed three cases, and `npm run build` passed. Generated Playwright traces and reports are ignored. Git checkpoint `35a3a0b`. Next was Step 30.

### Step 30 — Deployment and CI/CD

- Added a Node.js 24 runtime range, local same-origin delivery of the production frontend, a stricter frontend content policy, loopback binding by default, optional trusted proxy configuration, and graceful server shutdown. `docs/DEPLOYMENT.md` records build, readiness, configuration, and deployment boundaries. The read-only CI workflow performs locked installs, runtime dependency audits, coverage and threshold checks, frontend tests and build, and production Playwright verification. Action commits are pinned to verified releases. [Checkout release](https://github.com/actions/checkout/releases/tag/v7.0.1) · [Setup Node release](https://github.com/actions/setup-node/releases/tag/v7.2.0)
- Added three delivery tests for deep links, response headers, routing boundaries, and an absent frontend build. The security and delivery run passed eight cases. The backend coverage pipeline passed 56 unit and 315 integration cases, and the application gate passed at 99.59% lines and 98.58% branches. Frontend unit tests passed all three cases and the build succeeded. All six Playwright cases passed against the built frontend and production delivery middleware. Both production audits reported zero findings.
- A local startup of the production CLI against an isolated replica verified readiness, SPA fallback, CSP, and immutable hashed assets. Workflow YAML and action references were validated locally. Hosted CI, actual deployment, live Atlas, and POSIX shutdown behavior remain unverified in this Windows session. Git checkpoint `39b59e8`. Next was Step 31.

### Step 31 — Professional documentation and architecture

- Replaced the outdated starter README with a reproducible demo, development commands, API and verification links, and the actual AI-assistance history. Added architecture, relationship, and transaction diagrams in `docs/ARCHITECTURE.md`. It explains security, indexes, retries, and verified limits alongside the deployment, OpenAPI, project status, and design references.
- Checked relative documentation links and package scripts, and reviewed the architecture against source and the measured test evidence. In a fresh tracked snapshot of the application, both `npm ci` installs succeeded, the frontend production build succeeded, and the documented disposable demo started and listed its three seeded event fixtures. This step changed documentation only. Git checkpoint `7dfb990`. Next was Step 32.

### Step 32 — Final submission and interview preparation

- Added the walkthrough, evidence-backed technical questions, and submission checklist in [docs/INTERVIEW.md](docs/INTERVIEW.md). Cross-checked the recovery and development checkpoints, documentation links, release source, ignored secret paths, and tracked text for common credential patterns.
- Reverified the application in a fresh tracked snapshot from the Step 30 delivery commit. Both locked installs and the production build passed. `npm test` and `npm run test:coverage` each passed 56 unit and 315 integration cases with zero failures, skips, or cancellations. The application gate passed all 315 integration cases at 99.59% line and 98.58% branch coverage. The full native production report measured 96.11% line and 94.95% branch coverage across its seven loaded modules.
- Frontend `npm test` passed all three cases. `npm run test:e2e` passed all six cases against the production build in Chromium using an isolated MongoDB replica set. Both production dependency audits reported zero findings. The backend full audit retained 18 moderate development-tree entries. The frontend full audit reported zero findings.
- The submission is verified for a local demo. The assessment specification and AI-use policy, hosted CI, an external deployment, live Atlas, native screen-reader checks, and other browser engines remain unverified. These results did not involve a production database or an external publish operation. The final local checkpoint subject is `docs: record final verification and interview readiness (32)`.

## Final refinement checkpoints

- Phases 35–36 verified eight Chromium journeys and 222 focused event, validation, booking, concurrency, idempotency, and authorization cases. Added free bookings, incorrect sign-in, invalid quantity and dynamic total checks, and an administrator conflict scenario. The scenario fills a fixture event, verifies the sold-out view and rejected writes, and confirms seat restoration on cancellation. Corrected the negative total displayed for an invalid quantity. All writes used disposable replicas.
- Phase 37 exercised nine production-bundle scenarios in each of Chromium, Firefox, and WebKit, for 27 passing executions. The responsive test checked discovery with advanced filters, sign-in and registration, ticket controls, booking history, and the admin editor and actions at 320, 360, 390, 430, 768, 1024, 1440, and 1920 CSS pixels. Keyboard focus and reduced motion were exercised. Axe reported zero violations in the discovery and admin states for the enabled WCAG rules. This scope leaves native screen readers and physical devices unverified.
- Fixed two issues found during those runs. WebKit needed explicit tab focus for the skip link, and competing Playwright runs could remove each other's transient traces. The final verification used distinct browser-and-port artifact directories.
- Phase 39 refined the sticky navigation, search, card hierarchy, availability, auth and booking views. The photo walk and zine workshop have distinct original WebP artwork, registration and sign-in use different compositions, and booking history includes references and cancellation confirmation. The existing hero artwork and motion framework were retained. The built app supplied the [final screenshots](frontend/DESIGN.md#final-demo-screens).
- Phase 38 reviewed auth, access and ownership, input handling, delivery headers and origins, transaction races, logging and startup independently of the previous test count. Scoped Jest to the backend unit-test directory and made server shutdown safe to enter once. Both production audits and the full frontend audit had zero findings. The full backend audit retained 18 moderate development-only entries in the Jest tree. The lockfile retains the verified Jest release. [Engineering review](docs/ENGINEERING_REVIEW.md)
- Phases 40–42 verified local repository boundaries, ignored paths, history filenames and common credential signatures, clean lockfile installation for both packages, and parsed the CI workflow with pinned action revisions. Local regression passed 56 backend unit, 315 backend integration and three frontend unit tests. The native app gate passed at 99.59% lines and 98.58% branches. The seven-module native production-source report measured 95.93% lines and 94.95% branches. The 0.18-point full-source line drop follows the added shutdown guard. The production build passed with React Router's Vite directive warnings. Both install runs and the frontend unit script completed successfully via the Node npm CLI. The workstation's npm shim emitted a path error.
- The repeatable 6,000-event benchmark returned 20 rows in each case. The ordered category index examined 20 documents and 20 keys on the first page, down from 995 of each with the prior index. At offset 180 the ordered index examined 200 keys and 20 documents. Literal case-insensitive name search examined 4,088 documents and keys. These are execution-plan measurements on synthetic data. [Benchmark script](backend/scripts/benchmark-events.cjs)
- The production demo was restarted at `127.0.0.1:4174` against a disposable local replica set with 12 seeded events. The homepage, health, Swagger, and synthetic customer and administrator sign-in were verified against the restarted build. The repository's portable fixture launcher seeds four events to reproduce the smaller test catalog.
- Phases 43–44 added a capability-to-evidence map, submission checklist, and an interview guide with 55 project-specific answers and implementation references. Submission remains blocked on the original assessment and AI-use policy. Hosted GitHub Actions, HTTPS deployment, and Atlas rollout require separate authorization. [Submission guide](docs/INTERVIEW.md) · [Interview practice](docs/TECHNICAL_INTERVIEW.md)

## Release authorization checkpoint

- Phase 45 confirmed a clean starting checkpoint at `dcbb84e` on `codex-development`, the preserved `main` recovery commit, and no Git remotes. The existing loopback demo served the homepage, its built assets, health, deep links, and Swagger. Chromium verified both synthetic account dashboards. The original demo process remained running.
- Phase 47 checked history reachable through refs and reflogs at the starting checkpoint. The review covered 28 commits, 87 distinct tracked paths, commit messages, and 229 text blobs. The only credential-shaped match was a synthetic redaction-test URI using a reserved hostname. No restricted paths were tracked. GitHub CLI was unavailable, so CLI authentication could not be verified. The publication runbook proposes a private remote with `codex-development` as the remote default branch.
- Phases 48–50 validated the workflow YAML and the Render Blueprint against Render's published schema. A clean repository snapshot completed both lockfile installs using the proposed production flags, then built the frontend. Production startup and the standalone admin seed now require a matching explicit database target and reject reserved test/demo targets. A clean production install launched against an isolated replica on an ephemeral loopback port. Health, deep links, Swagger, index initialization, first admin creation and duplicate refusal, customer authorization, booking replay, cancellation, and exact seat restoration passed in the smoke run. [Deployment runbook](docs/DEPLOYMENT.md)
- Latest regression for the release changes passed 56 backend unit and 316 backend integration tests, three frontend unit tests, and all nine Chromium scenarios on the built app using the CI reporter. Full native production-source coverage measured 95.98% lines and 94.98% branches. The `app.js` threshold held at 99.59% lines and 98.58% branches across 316 cases. Production audits and the full frontend audit returned zero findings. The full backend audit still reports 18 moderate development-only entries in the Jest tree. Phase 37's Firefox and WebKit results remain historical.
- Phases 46 and 51–53 prepared the assessment intake checklist, a hosted smoke plan, release-link placeholders, and timed interview material using the existing 55 questions. The original assignment and AI-use policy were absent, so assessment compliance remains unverified. Publication, hosted CI, Atlas provisioning and smoke, and the hosted release require user authorization of the respective destination. [Submission and assessment intake](docs/INTERVIEW.md) · [Hosted smoke plan](docs/DEPLOYMENT.md#hosted-smoke-checklist) · [Technical walkthrough](docs/TECHNICAL_INTERVIEW.md)

## Hosted demo catalog

- The user confirmed the Render deployment and administrator access. On 13 December 2026 the deployed health endpoint reported a connected database, the public event API returned zero upcoming events, and the homepage and all six catalog artwork URLs responded successfully.
- Recovered the 12-event local catalog with three Concert, two Conference, two Sports, three Theatre, and two Other fixtures. The PowerShell importer uses the authenticated event API, masks the administrator password, confirms the exact destination, skips codes already in use, and verifies public event fields and artwork after creating events. It uses relative future dates in IST and integer prices in paise.
- The isolated test `node --test backend/scripts/test-populate-demo-events.cjs` passed. It exercised a rejected origin, declined confirmation, customer refusal, creation of all 12 fixtures, repeat execution, read-only verification, and an API conflict with a soft-deleted code. Chromium verified the local built homepage renders the imported events, dedicated photo-walk and workshop artwork, and the free price label.
- The operator confirmed the importer created 12 events, skipped zero, and verified 12/12. [Runbook and command](docs/DEPLOYMENT.md#populate-the-approved-hosted-demo-catalog)

## Phases 7.14–7.16 — Production verification and submission

- On 13 December 2026, the [live homepage](https://eventline-5okp.onrender.com), [health endpoint](https://eventline-5okp.onrender.com/api/health), [public catalog](https://eventline-5okp.onrender.com/api/events), [Swagger](https://eventline-5okp.onrender.com/api/docs/), and OpenAPI JSON returned HTTP 200. All 12 event names, venues, prices, capacities, categories, and future dates matched the demo plan. Category counts were Concert 3, Conference 2, Sports 2, Theatre 3, and Other 2. Every available-seat count was within capacity. Midnight Frequencies was observed at 158 of 160 seats after an earlier public read showed 160 of 160.
- Chromium rendered 12 cards and decoded their images using the six expected artwork paths. It verified title and venue search, the empty state, category and free-price filters, event detail and navigation, and viewport reflow at 1440, 390, and 320 CSS pixels. Public desktop and mobile screenshots record the deployed build. [Desktop](docs/screenshots/production-desktop.jpg) · [Mobile](docs/screenshots/production-mobile.jpg)
- With explicit approval, one synthetic customer registered and signed in. Anonymous and signed-in customer admin access were denied in both the UI and the API, with HTTP 401 and 403 respectively. One ticket for Monsoon Open Air reduced seats from 650 to 649. Cancellation appeared in history and restored the count to 650. The synthetic customer and cancelled booking remain in production. The owner separately verified administrator access.
- Production Chromium reported a CSP-blocked inlined font and a missing favicon. The local build now emits fonts as same-origin files and serves a matching PNG favicon. CSP is unchanged. The fixes are local and live verification of the fixes requires approval to deploy.
- Final local results were 56 backend unit tests, 316 backend integration tests, three frontend unit tests, 30 browser executions across Chromium, Firefox and WebKit, and the standalone importer test, all passing. The production build passed. The app coverage gate held at 99.59% line and 98.58% branch coverage. Full native coverage was 95.98% line and 94.98% branch coverage. Production dependency audits and the full frontend audit returned zero findings. The full backend audit retained 18 moderate development-only entries.
- The public GitHub repository uses `codex-development` as its default branch. The published branch's hosted CI passed on remote commit `3e9e1d7`. The reviewed public endpoints do not identify the deployed SHA. This phase prepared the submission description, live links, three-minute demonstration and checklist. The assessment specification, assessment date, and AI-use policy remain unavailable. [Hosted CI evidence](https://github.com/Incospark/eventline/actions/runs/49076396154) · [Submission guide](docs/INTERVIEW.md)
