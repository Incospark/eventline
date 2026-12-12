# Eventline deployment and CI

## Supported setup

Use Node.js 24, npm, and a reachable MongoDB replica set. The verification workstation used Node.js 24.13.1 and MongoDB 8.3.16 for isolated tests. The repository's `.node-version` and both package manifests constrain the supported Node.js major version. `npm ci` installs the exact dependencies from each lockfile.

## Build and run

From the repository root, install and build the frontend and install the backend. Supply actual secrets through the environment of the intended process. The backend also reads `backend/.env` when launched through its npm scripts. Keep that file out of source control.

```powershell
npm ci --prefix backend
npm ci --prefix frontend
npm --prefix frontend run build
$env:NODE_ENV = 'production'
$env:SERVE_FRONTEND = '1'
npm --prefix backend start
```

Open `http://127.0.0.1:5000` for the built app and `/api/health` for readiness. Same-origin mode serves `frontend/dist`, uses `/api` by default, and serves the SPA entry for application deep links. Use an HTTPS reverse proxy for external traffic. The proxy should preserve the expected origin and sanitize forwarding headers before Express uses them. When deploying the frontend separately, configure SPA route fallback on the static host, set `VITE_API_URL` at build time, and set `CLIENT_ORIGIN` on the API to the exact frontend origin.

## Configuration

| Variable | Use |
| --- | --- |
| `MONGODB_URI` | Required MongoDB replica-set connection string for application startup. Use a separate disposable database for demonstrations. |
| `JWT_SECRET` | Required secret of at least 32 characters. Generate a random value and store it in the deployment's secret manager. Rotating it invalidates current tokens. |
| `HOST` | API bind host. Defaults to `127.0.0.1`. Set explicitly when a trusted deployment topology requires a different bind address. |
| `PORT` | TCP port. Defaults to `5000`. |
| `CLIENT_ORIGIN` | Exact allowed browser origin for cross-origin API calls. Defaults to `http://localhost:5173`. |
| `TRUST_PROXY` | Optional IP, CIDR, or comma-separated list of known reverse-proxy addresses. Leave unset for direct connections. Use only when the named proxies remove or overwrite untrusted forwarding headers. |
| `SERVE_FRONTEND` | Set to `1` to serve the built frontend from the API process. The default is API-only. |
| `VITE_API_URL` | Optional frontend build-time API URL. The dev default is `http://localhost:5000/api`, and the production default is `/api`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Supplied for the manual `seed:admin` command. The password must contain at least 12 characters and at most 72 bytes. Seed only a database explicitly intended for the operation. |

On startup the models create required indexes. Existing Atlas data and index changes require explicit approval. A rollout of the category index can leave the old index in place until its retirement is reviewed separately. Authentication quotas currently live in each API process. Use shared quota storage or a consistent edge policy before relying on quotas across instances.

## Readiness and shutdown

- Poll `GET /api/health` without credentials. `200` reports a connected Mongoose client and `503` reports a disconnected client. This readiness check reports driver connection state. Monitor latency and errors separately if hosting the application.
- The API listens after connecting to MongoDB and initializing its models. Startup failures exit nonzero and avoid logging connection details. `SIGTERM` and `SIGINT` stop accepting requests and disconnect Mongoose after active requests close.
- The bundled UI sends a same-origin content policy, serves hashed build assets with immutable cache headers, and revalidates the entry page. The API sends no-store headers.

## CI and local parity

[The CI workflow](../.github/workflows/ci.yml) installs locked dependencies, checks production dependency advisories, runs backend coverage and its threshold gate, runs frontend tests and the build, and executes Playwright on the built bundle using a temporary replica set. The workflow uses read-only repository permissions and pinned action commits. It contains verification jobs only.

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

Production publishing, hosted CI execution, and verifying live infrastructure require a separately authorized environment. The latest results and remaining limitations are in [PROJECT_STATUS.md](../PROJECT_STATUS.md).
