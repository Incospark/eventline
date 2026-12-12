# Eventline demonstration and interview guide

The [technical interview practice guide](TECHNICAL_INTERVIEW.md) includes a short introduction, a five-minute demo, and 55 implementation questions with source references.

## Demo walkthrough

1. Reuse the running demo when its health endpoint is ready, or start the disposable app using the [README](../README.md). The portable launcher seeds four fixture events. Keep the development or Atlas database separate from demonstration data.
2. Show discovery on desktop and mobile. Select a category, show the price filters, then open an event. Explain that the API performs strict validation and returns a sorted page, with prices in integer paise.
3. Register a disposable customer, book two tickets, and open **My bookings**. Observe the booking status, retained price, and seat deduction. Cancel the booking and verify that the seats become available again.
4. Sign in with the disposable administrator fixture. Create an event, add seats, edit it, and soft-delete it when there are no confirmed bookings. Explain where the administrator role is enforced.
5. Open `/api/docs/`. Point to the booking and cancellation contracts, the idempotency key, and the error responses. The [booking sequence and model diagrams](ARCHITECTURE.md) show where the server and database enforce the rules.
6. Show the automated evidence. The isolated browser test simulates a lost response after commit and verifies that retry returns the stored booking without using another seat. The backend concurrency suite compares HTTP outcomes with persisted inventory. The [status record](../PROJECT_STATUS.md) contains the measured results and their limits.

```powershell
$env:EVENTLINE_E2E_PORT = '4175'
npm --prefix frontend run test:e2e -- --grep "retries a committed booking"
Remove-Item Env:EVENTLINE_E2E_PORT
Push-Location backend
node --test --test-concurrency=1 tests/concurrency.integration.cjs
npm run benchmark:events
Pop-Location
```

## Questions to prepare

| Question | Evidence-backed answer |
| --- | --- |
| How do you prevent overselling? | Booking conditionally updates an active future event only when enough seats exist. The decrement and booking insert share a MongoDB transaction. Contention and rollback tests assert the persisted seat invariant. In the tested eight-way last-seat race, one request succeeded. |
| Why does cancelling twice fail safely? | The first write matches the caller and a `confirmed` booking. After it becomes `cancelled`, another request cannot match that condition. The same transaction restores seats, and a failed event update rolls back the status change. |
| What happens if a response is lost after the booking commits? | A retry with the same user-scoped key and fingerprint returns the persisted booking with `200`. A changed event or quantity using the same key returns `409`. The unique partial index and transaction protect the losing write. |
| Why use a MongoDB replica set in tests? | The critical booking and cancellation paths require multi-document transactions. The temporary replica set exercises the real driver and storage operations. It gives reproducible single-node evidence for the tested cases. |
| How is administrator access enforced? | Tokens carry a user identifier and expire after eight hours. The API verifies the token, loads the user and current role, and checks the admin role on protected writes. The client guard helps users navigate. |
| How are prices and history preserved? | The server derives prices from the event in the booking transaction and persists integer paise per ticket and in total. History retains those amounts when the event's price changes. |
| Why use offset pagination and these indexes? | The event list has a simple page/limit contract and deterministic date and ID ordering. The ordered category index reduced a measured first-page query from 995 examined documents to 20 on the 6,000-event fixture. Deep offsets and unanchored text search still do more work. |
| How are errors kept safe? | Known parser and MongoDB failures are classified structurally. The API returns stable messages and reserves generic `500` responses for unexpected failures. The integration suite asserts response redaction, rollback, and recovery. |
| What would you change for scale? | Verify multi-node behavior, share rate-limit state across instances, and measure real traffic before changing search or pagination. A full production review would also address immediate session revocation, monitoring, and the deployment-specific proxy policy. |

## Evidence for a reviewer

| Capability | Implementation and evidence |
| --- | --- |
| Discovery, filtering, and pagination | [Events integration tests](../backend/tests/events.integration.cjs), [browser journeys](../frontend/e2e/eventline.spec.js), and [index benchmark](../backend/scripts/benchmark-events.cjs) |
| Booking, cancellation, and retry safety | [Architecture and data model](ARCHITECTURE.md), [concurrency tests](../backend/tests/concurrency.integration.cjs), and [idempotency tests](../backend/tests/idempotency.integration.cjs) |
| Authentication and administrator writes | [API contract](../backend/openapi.json), [authorization tests](../backend/tests/authorization.integration.cjs), and [admin screenshot](screenshots/administration.webp) |
| Responsive UI and accessibility | [Responsive tests](../frontend/e2e/responsive.spec.js), [mobile screenshot](screenshots/discovery-mobile.webp), and [verified scope](../PROJECT_STATUS.md) |
| Reproducible verification and deployment setup | [CI workflow](../.github/workflows/ci.yml) and [deployment guide](DEPLOYMENT.md) |

## Information to obtain from the hiring company

**Assessment compliance is unverified.** The original assignment and AI-use policy were absent from the project. The evidence above covers implemented functionality. Obtain the original documents and confirm:

1. The assignment version, required features and constraints, grading criteria, required test evidence, and any mandatory storage, deployment, or accessibility requirements.
2. The submission deadline and time zone, submission channel, required file and URL formats, and branch, tag, or commit expectations.
3. Whether a private repository is accepted, which reviewer accounts need access, whether reviewers require a public live URL, and how they should receive temporary login details securely.
4. Which AI tools and types of assistance are allowed, what must be disclosed, which prompt or transcript evidence is required, and whether generated assets need attribution.
5. Any license or third-party asset rules, and whether reviewer test data can persist or must be cleaned up afterward.

After receipt, record each verbatim requirement with its implementation link, test, demo step, status, and limitation. Resolve material gaps and prepare the required AI disclosure before submission.

## Submission checklist

- [x] Verify clean lockfile installs and a frontend production build.
- [x] Run backend regression, production coverage, and the application coverage gate.
- [x] Run frontend unit tests and browser tests against the isolated built app.
- [x] Verify runtime dependency audit results and record remaining development advisories.
- [x] Verify the local demo, API contract, release configuration, and recovery checkpoints.
- [x] Review core UI flows at mobile, tablet, and desktop widths and document accessibility scope.
- [ ] Obtain the original assessment requirements and AI-use policy, then confirm the requirement mapping and AI disclosure.
- [ ] Approve the repository owner, visibility, and reviewer access before publication. Record the repository URL and actual hosted CI run.
- [ ] If a live URL is required, approve the hosting destination and dedicated Atlas target, run the hosted smoke checklist, and record the URL and deployed commit.
- [ ] Review the package and submit it through the hiring company's authorized channel.
- [ ] Run native screen-reader and physical-device checks if the assessment requires them.
