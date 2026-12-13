# Eventline deployment and CI

The live service serves the frontend and API from one Render origin, using a dedicated MongoDB Atlas database. Hosted CI completed successfully for remote commit `3e9e1d7`. The public endpoints do not expose a deployed commit, so confirm the running revision in Render if the assessment requires it. [Live Eventline](https://eventline-5okp.onrender.com) · [Swagger](https://eventline-5okp.onrender.com/api/docs/) · [Hosted CI run](https://github.com/Incospark/eventline/actions/runs/49076396154)

## Supported setup

Use Node.js 24, npm, and a reachable MongoDB replica set. The verification workstation used Node.js 24.13.1 and MongoDB 8.3.16 for isolated tests. The repository's `.node-version` and both package manifests constrain the supported Node.js major version. `npm ci` installs the exact dependencies from each lockfile.

## Build and run

From the repository root, install the backend runtime dependencies and build the frontend. Set the intended database name in the process environment. Inject `MONGODB_URI` and `JWT_SECRET` through the approved secret store or a dedicated process environment. The development server can read `backend/.env`; production startup and the standalone admin seed use explicit process values.

```powershell
$env:NODE_ENV = 'production'
npm ci --prefix backend --omit=dev
npm ci --prefix frontend --include=dev
npm --prefix frontend run build
$env:SERVE_FRONTEND = '1'
$env:EVENTLINE_DATABASE_NAME = 'eventline_release'
npm --prefix backend start
```

Open `http://127.0.0.1:5000` for the built app and `/api/health` for readiness. Same-origin mode serves `frontend/dist`, uses `/api` by default, and serves the SPA entry for application deep links. Use an HTTPS reverse proxy for external traffic. The proxy should preserve the expected origin and sanitize forwarding headers before Express uses them. When deploying the frontend separately, configure SPA route fallback on the static host, set `VITE_API_URL` at build time, and set `CLIENT_ORIGIN` on the API to the exact frontend origin.

## Configuration

| Variable | Use |
| --- | --- |
| `MONGODB_URI` | Required MongoDB replica-set connection string. For production, include the database in its URI path. |
| `EVENTLINE_DATABASE_NAME` | Required for production startup and the admin seed. It must match the URI database exactly. Disposable test and demo names, MongoDB system databases, and the driver's default `test` database are rejected before connecting. |
| `JWT_SECRET` | Required secret of at least 32 characters. Generate a random value and store it in the deployment's secret manager. Rotating it invalidates current tokens. |
| `HOST` | API bind host. Defaults to `127.0.0.1`. Set explicitly when a trusted deployment topology requires a different bind address. |
| `PORT` | TCP port. Defaults to `5000`. |
| `CLIENT_ORIGIN` | Exact allowed browser origin for cross-origin API calls. Defaults to `http://localhost:5173` in development. Set the approved HTTPS origin on the deployment. |
| `TRUST_PROXY` | Optional IP, CIDR, or comma-separated list of known reverse-proxy addresses. Leave unset for direct connections. Use only when the named proxies remove or overwrite untrusted forwarding headers. |
| `SERVE_FRONTEND` | Set to `1` to serve the built frontend from the API process. The default is API-only. |
| `VITE_API_URL` | Optional frontend build-time API URL. The dev default is `http://localhost:5000/api`, and the production default is `/api`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Supplied in the dedicated operator process for the manual `seed:admin` command. The password must contain at least 12 characters and at most 72 bytes. |

On startup the models initialize required indexes before accepting traffic. Existing Atlas data and index changes require explicit approval. Authentication quotas currently live in each API process. Verify proxy attribution and use shared quota storage or a consistent edge policy before relying on quotas across instances.

## Atlas setup and initial data

1. After approval, use a dedicated replica-set cluster or an expressly approved dedicated database such as `eventline_release`. A single-node standalone MongoDB connection cannot support booking and cancellation transactions. Atlas Free can support a small demonstration, subject to its 0.5 GB storage limit, throughput limits, and reduced operational features. [MongoDB transaction requirements](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/) · [Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)
2. Create a separate database user with `readWrite` scoped to that database and restrict its cluster access. Startup must be able to create the collections and indexes. Copy the provider's TLS SRV connection string to the deployment secret manager with the intended database in the URI path. Give any approved bootstrap operator a separate, preferably temporary database user scoped to the same database. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)
3. Allow the hosting service's published outbound CIDRs in the dedicated Atlas project. For an approved one-time bootstrap from a workstation, use a temporary entry for its egress IP and expire or remove it afterward. Avoid a blanket network allowlist. Confirm that the chosen region has published egress ranges. [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/) · [Render outbound IP ranges](https://render.com/docs/outbound-ip-addresses)
4. After deployment, confirm readiness and review the expected index definitions using an approved Atlas operator. The event indexes support discovery order and category filters. The booking indexes support history and the user-scoped partial unique idempotency constraint. [Eventline model definitions](../backend/src/models.js)

### Bootstrap the first administrator after approval

Run this once from the repository root in a fresh PowerShell process. Confirm the approved cluster and database in Atlas before supplying the URI. Use a fresh private administrator password. The seed refuses an existing email and leaves that account untouched. The application can start with an empty catalog, and authorized administrators can add approved events through the UI. The local demo and browser fixtures use their own loopback replicas.

```powershell
$env:EVENTLINE_DATABASE_NAME = 'eventline_release'
$env:ADMIN_EMAIL = Read-Host 'Approved new administrator email'
try {
  $env:MONGODB_URI = [System.Net.NetworkCredential]::new('', (Read-Host 'Approved Atlas URI' -AsSecureString)).Password
  $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'New administrator password' -AsSecureString)).Password
  npm --prefix backend run seed:admin
  if ($LASTEXITCODE -ne 0) { throw 'Admin bootstrap failed; verify the target and account.' }
} finally {
  Remove-Item Env:MONGODB_URI, Env:ADMIN_PASSWORD, Env:ADMIN_EMAIL, Env:EVENTLINE_DATABASE_NAME -ErrorAction SilentlyContinue
}
```

### Populate the approved hosted demo catalog

From the Eventline repository root, run the following with PowerShell 7 once the website and production administrator are ready.

```powershell
pwsh -NoProfile -File .\backend\scripts\populate-demo-events.ps1
```

Type the exact URL shown by the script, `https://eventline-5okp.onrender.com`, to confirm writes. Enter the existing administrator email and masked password in the terminal. The script signs in over HTTPS and keeps credentials and the bearer token in process memory. It follows no redirects and requires no environment file, database access, push, or redeploy.

The [catalog](../backend/scripts/demo-events.json) reuses the twelve local demonstration concepts with fictional venue names. Prices use integer paise. Dates are calculated in IST when events are first created, with Saturday Indie Sessions placed on a Saturday. The API initializes every new seat as available. The photo walk and zine workshop continue to use their distinct frontend artwork.

The importer compares codes against the paginated public list. The API's unique index also protects codes for expired, soft-deleted, or concurrently created events. Existing records are skipped and left unchanged. A skipped code with different metadata or no public listing is reported as incomplete. After an error, review the public catalog before rerunning. Confirmed writes persist, while reruns skip existing codes. The importer leaves expired dates in place.

The script reports matching public events, category counts, future dates, prices, availability, homepage HTML, and artwork responses. For an independent read-only check, run the same command with `-VerifyOnly`. Use a browser to confirm the populated cards render on the production homepage.

To rehearse locally, build the frontend and run `node --test backend/scripts/test-populate-demo-events.cjs` from the root with the installed dependencies, PowerShell 7, and Playwright's Chromium. The test launches a fresh loopback API and a disposable replica. An installed Chrome executable can also be selected with `EVENTLINE_BROWSER_EXECUTABLE`.

#### Assessment dates and refresh

Verified on 13 December 2026, the existing catalog ranges from **15 December 2026 at 19:30 IST** to **6 January 2027 at 15:30 IST**. The free photo walk starts **19 December at 08:00 IST**. Events leave discovery as they start, so the full set is available only before the first event begins. An assessment after that date should confirm that its chosen events are still upcoming.

Once the assessment window is known, check the public catalog shortly before review. If a refresh is needed, obtain approval for fresh events with new, uniquely versioned demo codes. Set dates beyond the review window, rehearse the batch against an isolated local replica, and create the approved events through the authenticated API. Leave the existing events and bookings intact. Rerunning the current importer skips existing codes, including past or soft-deleted events.

## Readiness and shutdown

- Poll `GET /api/health` without credentials. `200` reports a connected Mongoose client and `503` reports a disconnected client. This readiness check reports driver connection state. Monitor latency and errors separately if hosting the application.
- The API listens after connecting to MongoDB and initializing its models. Startup failures exit nonzero and avoid logging connection details. `SIGTERM` and `SIGINT` stop accepting requests and disconnect Mongoose after active requests close.
- The bundled UI sends a same-origin content policy, serves hashed build assets with immutable cache headers, and revalidates the entry page. The API sends no-store headers.

## CI and local parity

[The CI workflow](../.github/workflows/ci.yml) installs locked dependencies, checks production dependency advisories, runs backend coverage and its threshold gate, runs frontend tests and the build, and executes Playwright on the built bundle using a temporary replica set. The workflow uses read-only repository permissions and pinned action commits. It downloads the MongoDB test binary when tests first need it and reports Playwright failures in the Actions log and annotations.

```powershell
npm --prefix backend audit --omit=dev --audit-level=moderate
npm --prefix frontend audit --omit=dev --audit-level=moderate
npm --prefix backend run test:coverage
npm --prefix backend run test:coverage:gate
npm --prefix frontend test
npm --prefix frontend run build
Push-Location frontend
npx playwright install chromium
$env:EVENTLINE_E2E_PRODUCTION = '1'
npm run test:e2e
Pop-Location
```

Set `EVENTLINE_BROWSER_EXECUTABLE` to an installed compatible Chromium executable to use it for local tests. Set `EVENTLINE_E2E_PORT` if the default loopback port `4174` is occupied. The test launcher refuses to reuse an existing web service and starts its own database. See the [Playwright CI instructions](https://playwright.dev/docs/ci) for browser system dependencies on Linux.

Run the built suite in the other supported engines from the repository root.

```powershell
Push-Location frontend
npx playwright install firefox webkit
$env:EVENTLINE_E2E_PRODUCTION = '1'
$env:EVENTLINE_E2E_PORT = '4175'
$env:EVENTLINE_BROWSER_ENGINE = 'firefox'
npm run test:e2e
$env:EVENTLINE_BROWSER_ENGINE = 'webkit'
npm run test:e2e
Remove-Item Env:EVENTLINE_BROWSER_ENGINE, Env:EVENTLINE_E2E_PORT, Env:EVENTLINE_E2E_PRODUCTION
Pop-Location
```

## GitHub publication after approval

Proposed repository name is `eventline`, with private visibility until the hiring company confirms its access and visibility requirements. Suggested description is “Full-stack event ticket booking with transactional inventory, safe retries, and an administrator dashboard.”

Publish only `codex-development` and use it as the remote default branch. This keeps the local `main` recovery checkpoint intact. Confirm the approved GitHub owner, repository name, and reviewer access before creating it. Check licensing and disclosure requirements before making any visibility change.

If GitHub CLI is available, use `gh auth status --hostname github.com` to verify the intended account. For publication through the web UI, create an empty private repository without starter files and run only the Git commands below. Set the default branch in repository settings. [GitHub CLI repository creation](https://cli.github.com/manual/gh_repo_create) · [GitHub CLI authentication status](https://cli.github.com/manual/gh_auth_status)

```powershell
$owner = '<approved GitHub owner>'
gh auth status --hostname github.com
gh repo create "$owner/eventline" --private --description 'Full-stack event ticket booking with transactional inventory, safe retries, and an administrator dashboard.'
git remote add origin "https://github.com/$owner/eventline.git"
git push --set-upstream origin codex-development
gh repo edit "$owner/eventline" --default-branch codex-development
```

## Hosted CI after authorized publication

Enable GitHub Actions for the repository. The push to `codex-development` triggers **Eventline checks**. To run it again, select **Run workflow** on the Actions page or use the commands below from an authenticated checkout. Compare the run's commit with `git rev-parse codex-development`, and use the failed step logs and Playwright annotations for diagnostics. The workflow creates its own test database and runs without Atlas or application secrets. [GitHub manual workflow instructions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)

```powershell
gh workflow run ci.yml --ref codex-development
gh run list --workflow ci.yml --branch codex-development --limit 5
gh run watch <run-id> --exit-status
```

## Hosting, rollout and rollback

**Recommended preview host:** One Render web service serves the React build and Express API over managed HTTPS. The [local Blueprint](../render.yaml) proposes the free plan and disables automatic deploys after creation. An initial Blueprint import can create and deploy the service, so wait for approval of the destination, visibility and database before importing it. For a manual service, use the following settings. [Render Express guide](https://render.com/docs/deploy-node-express-app) · [Blueprint specification](https://render.com/docs/blueprint-spec)

| Setting | Proposed value |
| --- | --- |
| Root, branch, runtime | Repository root (leave the Render field blank), `codex-development`, Node.js 24 from `.node-version` |
| Build | `npm ci --prefix backend --omit=dev && npm ci --prefix frontend --include=dev && npm --prefix frontend run build` |
| Start | `npm --prefix backend start` |
| Readiness | `/api/health`. Render supplies the port. |
| Settings | `NODE_ENV=production`, `SERVE_FRONTEND=1`, `HOST=0.0.0.0`, `EVENTLINE_DATABASE_NAME=eventline_release`, and `CLIENT_ORIGIN` set to the assigned HTTPS origin. Keep the frontend API URL relative. |
| Secrets | `MONGODB_URI` and `JWT_SECRET` in the host's secret settings. |

Render Free services sleep after 15 minutes without inbound traffic and typically take about a minute to wake. The filesystem is ephemeral, the workspace receives 750 free instance hours per calendar month, and bandwidth, builds, and service-initiated traffic are subject to limits. Free services have no shell or one-off jobs and retain only two previous deploys as rollback targets. Use the existing local build for a time-sensitive interview. Railway Free also supports Node and HTTPS, with metered resource allowances and sleeping services. It would still need a separately approved Atlas replica set and an outbound-network plan. [Render Free limits](https://render.com/docs/free) · [Railway Free limits](https://docs.railway.com/pricing/free-plan)

Once authorized, start with a passing CI commit and record its SHA. Keep automatic deployments off, configure the network and secrets, verify forwarded-header handling before setting `TRUST_PROXY`, then deploy the approved commit. After running the smoke checklist, record the deployed SHA and URL. If smoke fails, roll back to the previous known-good deployment in Render's **Events** view or redeploy a known-good SHA. Reconfirm environment settings and rerun smoke. Application rollback leaves Atlas records and indexes in place. Any data recovery or index rollback needs a separately reviewed plan. [Render deploys](https://render.com/docs/deploys) · [Render rollbacks](https://render.com/docs/rollbacks)

## Hosted smoke checklist

Use an approved dedicated release database. Record the URL, commit, execution time, and outcome. Use a new synthetic customer, the privately provisioned administrator, and one uniquely coded future event reserved for this check. Keep account details, credentials, and tokens out of the record.

| Walkthrough | Expected evidence |
| --- | --- |
| HTTPS delivery | Homepage and a direct deep link load over HTTPS. Confirm built JS, CSS, and images load and the app calls the relative `/api`. |
| API readiness and docs | `/api/health` returns 200 and reports a connected database. The current build serves `/api/docs/` and `/api/openapi.json`; verify the approved exposure policy before handoff. |
| Customer and access control | Register and sign in. Verify protected history loads and a customer cannot perform admin writes through either the UI or the API. Check invalid credentials return a usable, sanitized error. |
| Event management | As admin, create the designated event, edit its title, and add known capacity. Verify the changes from discovery and event detail. |
| Discovery | Search for the dedicated event by title and venue. Verify category, date, and price filtering and one empty-result state. |
| Booking and cancellation | Record starting capacity, book two tickets, confirm the history entry and two-seat deduction, then cancel and verify the cancelled history record and exact capacity restoration. |
| Cleanup and responsive checks | Soft-delete only the designated event if the smoke authorization permits it. Keep the cancelled booking as history. Test discovery and navigation at mobile and desktop widths and check that errors remain actionable. |

The hosted smoke run should use ordinary single-user requests. Load and contention tests belong on disposable local or staging replicas.

The 13 December 2026 production smoke verified the public catalog, all six artwork URLs, desktop and mobile rendering, registration and sign-in, and the anonymous and customer admin access checks. One approved ticket booking and cancellation changed Monsoon Open Air's seat count from 650 to 649 and back to 650. The synthetic account and cancelled booking were retained. Admin dashboard access was verified separately by the owner. The production browser reported a CSP-blocked inlined font and a missing favicon. The local patch serves both as same-origin files under the existing CSP and awaits an approved deploy. [Latest verification](../PROJECT_STATUS.md)
