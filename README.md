# Eventline — Event Ticket Booking System

AI-generated starter implementation, not a verified assessment submission. Original assessment specification was not supplied; requirements are based on the provided planning conversation.

## Setup (Windows / VS Code)
Install Node.js 22 and create a MongoDB Atlas database user and network access rule. Transactions require Atlas or a replica set; standalone MongoDB will not work for booking.

Open the extracted folder in VS Code. In terminal 1:

```powershell
cd backend
npm install
Copy-Item .env.example .env
```
Edit `.env` with your Atlas connection string, random JWT secret (32+ characters), and admin credentials. Never commit `.env`.

```powershell
npm run seed:admin
npm test
npm run dev
```
In terminal 2:
```powershell
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. API: http://localhost:5000/api. The frontend can override the API location with `VITE_API_URL`. The API uses integer paise and the UI displays rupees. The short-lived sign-in session can survive a reload in the same browser tab. Signing out clears it from that tab.

## API

With the local backend running, open [Swagger UI](http://localhost:5000/api/docs/) or retrieve the [OpenAPI document](http://localhost:5000/api/openapi.json). Use only disposable accounts and an isolated replica set when trying write operations. The [versioned specification](backend/openapi.json) can also be read offline.
- GET /api/health returns `200` when the database is connected and `503` otherwise.
- POST /api/auth/register, /login (under /api/auth)
- GET /api/events, /api/events/search, /api/events/:id
- POST /api/events; PUT and DELETE /api/events/:id (admin)
- POST /api/events/:id/book with `{ "tickets": 2 }` (authenticated)
- POST /api/events/:id/add-seats with `{ "seats": 5 }` (admin)
- GET /api/bookings/me; POST /api/bookings/:id/cancel (authenticated)

Send Authorization: Bearer TOKEN. Event creation/update fields: code, name, venue, category, date (ISO timestamp), price (paise), totalSeats. Deletion is soft deletion to retain history. Date changes and capacity reductions conflicting with confirmed bookings are rejected.

Bookings accept an optional `Idempotency-Key` header scoped to the signed-in user. Choose a new key for each intended booking and reuse it on retries of the same event and ticket quantity. Keys accept 1–128 letters, digits, dots, underscores, colons, or hyphens. A new booking returns `201`, an identical replay returns the current booking with `200`, and changing the request while reusing the same key returns `409`. A failed transaction leaves the key available for retry.

Registration, login, event creation and update, seat additions, and booking consume JSON objects. Cancellation and deletion need no body. Prices and quantities are integers. JSON parsing and model validation return `400`, unsupported request media types return `415`, and request bodies above 32 KB return `413`.

The list and search endpoints accept `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice`, `page`, and `limit`. Price filters use integer paise. Pagination accepts `page` from 1 to 10,000 and `limit` from 1 to 100. Event dates and search timestamps accept explicit offsets or `Z`. Zone-free timestamps use UTC. Date-only boundaries represent UTC calendar days, including the entire selected `to` day. The admin form converts the entered local time to an explicit UTC timestamp before sending it.

## Verification still required
Run dependency installation, frontend build, backend tests and Atlas integration tests. Unit tests currently cover numeric/date validation only. Add Supertest integration tests for authentication, event CRUD, concurrent bookings/cancellations, rollback, authorization, filters and frontend tests. Verify timezone boundaries, rate limiting, validation, accessibility and all assessment-specific rules. No real database or browser test results are claimed. Admin list currently shows upcoming events only. No deployment or screenshots included.

## My AI Usage
ChatGPT generated this initial implementation and documentation. This is not evidence of test-first development. Add your actual review, fixes, test results and personal reflection. Preserve actual AI conversation exports in prompts/ after checking for secrets. Do not fabricate RED/GREEN commits; use genuine failing tests before implementing subsequent fixes and features. Check the original assessment AI policy before submitting.
