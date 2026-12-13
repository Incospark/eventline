# Eventline

Eventline is a full-stack event ticket booking application. Customers can find events, reserve tickets, review booking history, and cancel eligible reservations. Administrators manage events and capacity. The central engineering problem is protecting inventory when customers compete for the same seats, retry a request after losing the response, or cancel while an administrator edits the event. MongoDB transactions, conditional writes, and idempotency keys protect these workflows, with regression tests using an isolated replica set.

[Live application](https://eventline-5okp.onrender.com) · [Swagger API documentation](https://eventline-5okp.onrender.com/api/docs/) · [Service health](https://eventline-5okp.onrender.com/api/health) · [GitHub repository](https://github.com/Incospark/eventline)

Render Free can put the service to sleep after 15 minutes without traffic. The first request may take about a minute to wake it. [Render Free limits](https://render.com/docs/free)

| Area | Implementation |
| --- | --- |
| Frontend | React, React Router, Vite, Axios, Tailwind, and custom design tokens |
| API | Node.js 24, Express, Mongoose, bcrypt, and Bearer JWTs |
| Data | MongoDB replica set with users, events, and bookings |
| Verification | Jest, Node's test runner, Supertest, Playwright, and axe-core |

[Architecture](docs/ARCHITECTURE.md) · [API specification](backend/openapi.json) · [Deployment and CI](docs/DEPLOYMENT.md) · [Design and artwork](frontend/DESIGN.md) · [Engineering review](docs/ENGINEERING_REVIEW.md) · [Demo and submission](docs/INTERVIEW.md) · [Technical interview practice](docs/TECHNICAL_INTERVIEW.md) · [Verified status](PROJECT_STATUS.md)

[Production desktop](docs/screenshots/production-desktop.jpg) · [Production mobile](docs/screenshots/production-mobile.jpg) · [Local booking history](docs/screenshots/booking-history.webp) · [Local administration](docs/screenshots/administration.webp)

The production deployment serves the React build and Express API from a single Render service backed by a dedicated MongoDB Atlas database. The [deployment guide](docs/DEPLOYMENT.md) describes required environment variables, the [repeatable demo catalog importer](docs/DEPLOYMENT.md#populate-the-approved-hosted-demo-catalog), and how to prepare fresh event dates before a review.

## Run a disposable demo

Install Node.js 24. From the repository root, run the following in PowerShell. The demo starts its own localhost API and temporary MongoDB replica set, with four illustrative events and a test administrator. It discards its data when stopped.

```powershell
npm ci --prefix backend
npm ci --prefix frontend
Push-Location frontend
$env:EVENTLINE_E2E_PORT = '4174'
node e2e/start-test-app.cjs
```

Open [Eventline on loopback](http://127.0.0.1:4174). Register a disposable customer using any valid test email and a synthetic password. For the admin journey, use the demo-only identity in [the browser fixtures](frontend/e2e/fixtures.cjs). Stop the demo with Ctrl+C. In the same PowerShell session run `Pop-Location` to return to the repository root.

## Develop with a local database

For persistent development data, create a separate MongoDB replica set and configure the backend once from [its environment template](backend/.env.example). Set a random signing secret through environment configuration, and keep the resulting environment file out of Git. The disposable demo and automated tests use their own replica sets.

```powershell
npm --prefix backend run dev
```

In a separate PowerShell window from the repository root, run `npm --prefix frontend run dev`. The dev UI defaults to `http://localhost:5173` and the API to `http://localhost:5000/api`. Use a `VITE_API_URL` override when the API is served elsewhere. For an administrator, use the [explicit database bootstrap procedure](docs/DEPLOYMENT.md#bootstrap-the-first-administrator-after-approval) with your dedicated local database.

## API and booking behavior

Swagger UI lives at `/api/docs/`, the machine-readable document at `/api/openapi.json`, and readiness at `/api/health`. Signed-in requests use `Authorization: Bearer <token>`. See the specification for payloads, access rules, and status codes.

| Area | API surface |
| --- | --- |
| Accounts | `POST /api/auth/register`, `POST /api/auth/login` |
| Discovery | `GET /api/events`, `GET /api/events/search`, `GET /api/events/{id}` |
| Bookings | `POST /api/events/{id}/book`, `GET /api/bookings/me`, `POST /api/bookings/{id}/cancel` |
| Administration | `POST /api/events`, `PUT /api/events/{id}`, `POST /api/events/{id}/add-seats`, `DELETE /api/events/{id}` |

- Prices use integer paise. Timestamp inputs with no timezone use UTC. A date-only end filter includes the whole UTC calendar day.
- Booking accepts an optional `Idempotency-Key` header. Use a new key for each intended booking and reuse it on a retry of the same event and quantity. The API returns `201` for a new booking, `200` for an identical replay, and `409` for a changed request using the same key.
- Booking and seat deduction commit together. Cancellation restores seats only once and preserves history. The booked price remains fixed after event repricing.

## Verify

| Command from the repository root | Scope |
| --- | --- |
| `npm --prefix backend test` | Backend unit and isolated API integration tests |
| `npm --prefix backend run test:coverage` | Separate production-source unit and integration reports |
| `npm --prefix backend run test:coverage:gate` | At least 99% line and 95% branch coverage for `src/app.js` |
| `npm --prefix backend run benchmark:events` | Repeatable event-list query plans on 6,000 synthetic records |
| `npm --prefix frontend test` | Frontend session and API query contracts |
| `npm --prefix frontend run build` | Frontend production bundle |
| `npm --prefix frontend run test:e2e` | Playwright tests using local services and disposable fixtures |

For browser tests, install Chromium with `npx playwright install chromium` from `frontend`, or set `EVENTLINE_BROWSER_EXECUTABLE` to an installed compatible Chromium executable. Set `EVENTLINE_E2E_PRODUCTION=1` after building to test the release bundle. The [verification guide](docs/DEPLOYMENT.md#ci-and-local-parity) includes Firefox and WebKit commands. See the [project status](PROJECT_STATUS.md) for measured results.

## Development and AI assistance

The initial project and later autonomous engineering used ChatGPT and Codex. Git milestones, source tests, and recorded results describe the actual development history. The original assessment specification and AI-use policy were unavailable in this workspace. Preserve real conversation exports under [prompts](prompts/README.md) only after checking them for secrets, and check the applicable assessment policy before submitting.
