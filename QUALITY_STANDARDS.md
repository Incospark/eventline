# Eventline engineering and design standards

Apply these standards to changes on `codex-development`. Use the [agent instructions](AGENTS.md) for repository boundaries, the [roadmap](DEVELOPMENT_ROADMAP.md) for milestone acceptance, and the [project status](PROJECT_STATUS.md) for verified results and known limitations.

## Architecture and code

- Extend the existing Node.js, Express, Mongoose, React, and Vite application incrementally. Introduce an abstraction, dependency, or framework change when it addresses a clear need and its cost is justified.
- Reuse established validators, transaction boundaries, API contracts, and UI patterns. Separate domain rules, persistence, transport, and rendering where it improves readability. Use descriptive names, simple control flow, and comments for decisions that the code cannot explain on its own.
- Verify changes through the ordinary API and UI entry points. Preserve client compatibility and handling of existing stored records. Document intentional contract changes, migration effects, and recovery behavior.
- Make writes consistent under errors, retries, and concurrency. Release sessions and other resources on success and failure. Keep logic shared when multiple paths need to enforce the same business rule.

## Testing and evidence

- Use Jest for focused unit tests and Node's test runner with Supertest for HTTP integration. Use temporary, isolated MongoDB replica sets for transaction tests. Use synthetic users, events, and credentials. Browser tests must also use isolated disposable data.
- Verify success, unauthorized and forbidden behavior, invalid input, boundary values, rollback, and invariant preservation based on the behavior changed. Test both response contracts and persisted effects when an operation writes data.
- Coordinate concurrent tests deterministically where order matters. Record observed accepted and rejected requests and assert the persisted result. Prefer explicit readiness signals over arbitrary sleeps.
- Run targeted cases before the relevant regression and coverage checks. Preserve preexisting assertions. Record commands, runtime, passes, failures, skips, cancellations, coverage scope, and any verification gaps in `PROJECT_STATUS.md`.
- Measure coverage from an explicit production-source denominator and document exclusions. Use meaningful assertions on important behavior, particularly under booking retries, contention, and rollback. Treat old results as historical evidence and current runs as the basis for completion claims.

## Security and configuration

- Validate and authorize on the server. Explicitly select writable fields. Reject malformed or unexpected input early and preserve legitimate client behavior. Treat client-supplied ownership, roles, prices, and inventory as untrusted.
- Review changes affecting account enumeration, password hashing, JWT expiry and verification, current database roles, ownership, CORS, rate limits, security headers, and input validation. Keep authentication and authorization semantics explicit.
- Classify errors by trusted application errors and structured library metadata or classes. Use stable public messages for storage, parser, and unexpected errors. Keep request contents, credentials, database internals, and sensitive exception messages out of client errors and logs.
- Keep actual secrets in approved local or deployment configuration. Commit sanitized example values and synthetic fixtures only. Review dependency and configuration changes for security, compatibility, and scope. Obtain approval before any forced audit fix, external deployment, publication, or production data operation.

## Database and inventory integrity

- Preserve `availableSeats + confirmedBookedTickets = totalSeats` and `0 <= availableSeats <= totalSeats`. Enforce booking quantity and availability in the write condition, including under contention.
- Use transactions for dependent booking and inventory writes. Scope cancellation to the requester and confirmed booking status, restore seats once, and verify rollback when either write fails. Keep admin mutations compatible with existing reservations and retained booking history.
- Derive ownership and prices from authenticated and persisted data. Calculate with integer paise, keep historical price snapshots, and test capacity, price, and duplicate-request boundaries.
- Use explicit, justified indexes, including uniqueness where it enforces a business rule. Evaluate existing records and compatibility when changing schemas. Test data changes using isolated datasets and document operational migrations that require approval.

## Performance and reliability

- Measure a representative workload before changing performance-sensitive behavior. Record dataset, environment, command, observed results, and the limits of any improvement claim.
- Use query plans and timing to evaluate indexes, projections, filtering, pagination, search, and transaction duration. Preserve stable ordering and functional results when optimizing.
- Keep retries bounded and preserve idempotency where operations can be retried. Provide clear loading, timeout, failure, and recovery behavior. Add caching or other infrastructure when measured requirements justify its operational cost.

## Accessibility and responsive design

- Target WCAG 2.2 AA where applicable. Use semantic elements, meaningful labels, visible focus, logical keyboard navigation, clear validation feedback, and adequate contrast and touch targets. Announce important state changes accessibly.
- Verify discovery, event details, booking, cancellation, authentication, and admin flows on representative mobile, tablet, laptop, and desktop sizes. Include keyboard and screen-reader checks alongside automated checks.
- Respect reduced-motion preferences. Keep animations and loading feedback compatible with focus, interaction, and assistive technology.

## Premium frontend design

- Begin the major redesign after the backend engineering phases and the applicable frontend prerequisites. Build an original Eventline identity inspired by the typographic and spatial refinement of Apple and Samsung. Use original layouts, branding, and assets.
- Invest in typography, spacing, layout rhythm, visual hierarchy, imagery, and clear actions. Carry the same standards across event discovery, event cards, immersive details, authentication, booking and cancellation, and the administration dashboard.
- Design complete loading, empty, error, sold-out, and success states. Keep forms legible and interactions deliberate. Use restrained effects and purposeful motion, with visual polish that supports the task in front of the user.
- Review real rendered screens across viewports and representative states. Verify functionality, responsive behavior, and accessibility alongside the visual review.

## Documentation and delivery

- Keep the API specification, architecture and data diagrams, setup commands, configuration templates, and operational guidance consistent with the repository. Document significant design decisions and known tradeoffs with evidence.
- Record how authentication, transactions, concurrency, idempotency, failure handling, coverage, and test isolation work. Explain the limits of what has been tested and measured.
- Keep installation, verification, and demo steps reproducible. Label externally unverified deployment steps as pending and maintain an accurate submission checklist. Anchor interview claims to the implementation and measured results.
