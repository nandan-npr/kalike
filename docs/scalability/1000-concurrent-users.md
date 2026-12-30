# KALIKE scale-readiness and 1,000-user test plan

## What this branch changes

- Reuses a single Mongoose connection promise per warm function instance and caps each MongoDB pool. Defaults are max pool 5, min pool 0, max connecting 2, 30-second idle retirement and a 2-second wait-queue timeout.
- Supports an Upstash Redis REST store for cross-instance rate limits. Limits are keyed by account for login/reset actions and by IP for broader traffic controls. If Upstash is unreachable, the store falls back to bounded per-instance memory and logs a warning; the limits are then no longer globally coordinated until Redis recovers.
- Raises the general per-IP request ceiling to 150,000 requests per 15 minutes to reduce false blocks on a shared campus network while retaining stricter login, account-registration and password-reset protections.
- Adds a database-independent `/api/v1/health/live` endpoint. The existing `/api/v1/health` remains the database readiness check.
- Caches the shared roadmap catalogue for 30 seconds per warm instance, reduces fields fetched for student overview, and uses one faceted activity aggregation while preserving the existing 365-day chart and all-time recent-activity behavior.
- Applies atomic conditional writes to student topic progress so repeated concurrent requests for the same status do not generate duplicate activity entries.
- Adds an idempotency key to study-session submissions. The same key and duration returns the original result; reusing the key with a different duration returns HTTP 409. The browser retains the key and exposes a retry action if saving fails.

Authentication deliberately still validates both the session and user record on each authenticated request. This preserves prompt logout, password-reset and account-disable revocation. Do not add a session cache until profiling proves it necessary and a maximum revocation delay has been explicitly accepted.

## Production environment values

Add these in the Vercel project environment settings. Do not commit real values:

```dotenv
MONGODB_MAX_POOL_SIZE=5
MONGODB_MIN_POOL_SIZE=0
MONGODB_WAIT_QUEUE_TIMEOUT_MS=2000
UPSTASH_REDIS_REST_URL=https://<your-upstash-rest-endpoint>
UPSTASH_REDIS_REST_TOKEN=<secret>
```

The Upstash values must be the REST URL and REST token for the Redis database linked to the KALIKE deployment. Add the same values to Vercel Preview and Production separately if both environments use different databases. Without them, express-rate-limit uses its default per-instance memory store: useful for local development, but not a distributed limit across Vercel instances.

The database URI remains the existing Atlas connection URI. The application explicitly selects the `kalike` database. Never point this deployment at `career_readiness`.

## Dedicated staging setup (required before the load test)

Do not reuse the production MongoDB URI or production student accounts.

1. Create a **separate Atlas staging cluster** in a region close to the Vercel function region. Create a staging database user and allow only the required network access. The application selects the database name `kalike` explicitly, so the cluster's staging database must also be named `kalike`.
2. In Vercel, create **Preview** environment variables scoped to branch `perf/scale-readiness-hardening`: `NODE_ENV=production`, `MONGODB_URI` (the staging cluster URI), `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (two different random values, at least 32 characters), `FRONTEND_ORIGIN` and `CLIENT_BASE_URL` (the staging preview origin), `MONGODB_MAX_POOL_SIZE=5`, `MONGODB_MIN_POOL_SIZE=0`, and `MONGODB_WAIT_QUEUE_TIMEOUT_MS=2000`.
3. Create a dedicated Upstash Redis database for staging and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to that same branch-scoped Vercel Preview environment. The application deliberately accepts these two values only as a pair.
4. Keep Vercel Preview protection enabled. In Vercel **Settings → Deployment Protection → Protection Bypass for Automation**, create a secret labelled for GitHub staging load tests. Store that secret only in the GitHub environment below; the k6 script sends it in the `x-vercel-protection-bypass` request header.
5. In GitHub, create the environment `staging-load-test` and add these environment secrets:
   - `K6_STAGING_BASE_URL`: the HTTPS origin of the dedicated staging preview deployment.
   - `K6_STAGING_USERS_CSV`: 1,000 distinct staging-only student email addresses, one per line.
   - `K6_STAGING_USER_PASSWORD`: the password shared by those seeded test students.
   - `K6_STAGING_ROADMAP_SLUG`: a roadmap slug from the staging catalogue.
   - `K6_STAGING_TOPIC_ID`: a canonical topic ID from that roadmap.
   - `VERCEL_AUTOMATION_BYPASS_SECRET`: the Vercel automation bypass secret from step 4.

The `staging-load-test` GitHub Actions workflow refuses known KALIKE production domains, requires the explicit `YES - STAGING ONLY` confirmation, checks that the API and database are ready, verifies the test-account count and uniqueness, then runs the staged VU profile. It uploads `k6-summary.json` even when thresholds fail. Run it from **GitHub → Actions → KALIKE staging load test → Run workflow**. Start with 25 VUs. Only proceed to 1,000 VUs after the staging cluster and hosting plan are sized for the test.

Vercel Preview deployments in this project are protected by SSO. The bypass secret is required for non-interactive k6 requests; do not disable preview protection just to make a load test work.


## Current infrastructure constraints to resolve

The previously inspected Vercel project was on Hobby, using Node 22, Fluid Compute, and the `iad1` function region. Confirm the current setting before a real test. Functions should be close to the Atlas cluster; a region mismatch adds latency to every database operation. Hobby does not provide the same region choice as Pro.

MongoDB Atlas M0 is a development/free tier with strict shared limits (including a 500-connection ceiling, 100 read/write operations per second, and 512 MB storage). Capping a pool at five reduces per-instance connection growth; it does not make a thousand-user workload fit within M0. The number of registered users or concurrent browser sessions is not the same as the number of MongoDB connections. Real demand depends on active Vercel instances, request rate, query fan-out and pool utilization.

Before accepting a 1,000-active-user claim:
1. Inspect the Atlas cluster region and align the Vercel function region to it. Do not change a paid plan or cluster tier without the account owner's decision.
2. Use a dedicated staging Atlas cluster with a paid tier appropriate for the test. M0 is not a meaningful final capacity target for this workload.
3. Configure Upstash and verify its REST health and rate-limit behavior across multiple Vercel instances.
4. Review Vercel concurrency, function duration, memory and invocation metrics during the run.
5. Check actual Atlas indexes and query plans with `explain('executionStats')` on the staging dataset. Some single-field indexes may be redundant with compound indexes, but do not drop any until query plans and index usage prove it safe.
6. Keep backups and restore procedures verified before production data is introduced.

No code-only change can upgrade Atlas M0, move an Atlas cluster, change the Vercel billing plan, provision Upstash credentials, or confirm the region. Those are external account and billing actions.

## Load-test prerequisites

Use a staging deployment and staging database only. Do not point k6 at production or real student accounts.

### 1. Seed realistic catalogue data

Run the existing roadmap seed task against the staging database. Use an existing roadmap slug and one canonical topic id from that catalogue.

### 2. Prepare 1,000 distinct test students

Create 1,000 staging student accounts with a common test password. Put one email address per line in `k6/users.csv`. The file is ignored by Git. Do not add real student emails or passwords to the repository.

### 3. Install k6

Install the official k6 CLI on the machine or runner that will execute the test.

### 4. Run the staged student journey

PowerShell example:

```powershell
$env:BASE_URL = "https://YOUR-STAGING-DEPLOYMENT"
$env:K6_USERS_FILE = "./k6/users.csv"
$env:K6_USER_PASSWORD = "YOUR-STAGING-TEST-PASSWORD"
$env:K6_ROADMAP_SLUG = "YOUR-SEEDED-ROADMAP-SLUG"
$env:K6_TOPIC_ID = "YOUR-SEEDED-CANONICAL-TOPIC-ID"
$env:K6_MAX_VUS = "1000"
k6 run .\\k6\\kalike-capacity.js
```

The test ramps through 25, 50, 100, 250, 500 and 1,000 virtual users, holding each level. Every VU signs in as its own test student. The steady-state mix requests the student dashboard and one of roadmap browsing, progress update or idempotent study-session write at roughly one two-request journey per 20 seconds per user. This is a controlled workload model, not a guarantee that all real users behave identically.

For an initial safe check, set `K6_MAX_VUS=25`. Do not jump directly to 1,000 on M0.

### 5. Test registration bursts separately

Registration executes bcrypt and creates multiple database records. It has a per-IP ceiling of 500 registrations per hour and per-email protection. The separate script defaults to 100 VUs and allows at most 500 VUs:

```powershell
$env:BASE_URL = "https://YOUR-STAGING-DEPLOYMENT"
$env:K6_REGISTRATION_DOMAIN = "example.test"
$env:K6_REGISTER_PASSWORD = "YOUR-STAGING-TEST-PASSWORD"
$env:K6_MAX_VUS = "100"
$env:K6_STAGING_CONFIRMATION = "YES - STAGING ONLY"
k6 run .\\k6\\kalike-registration.js
```

Use a reserved `.test` or `.example` email domain; the script refuses other domains, known production hosts and runs without the explicit staging confirmation. It also checks API and database readiness before generating registrations. The registration flow does not need SMTP. The script creates new student records in the staging database. Clean them up after reviewing the results.

## Test pass criteria

The default k6 thresholds are:
- Less than 1% failed HTTP requests.
- HTTP p95 below 1 second and p99 below 2 seconds for the student journey.
- At least 99% successful checks.

Also verify in Atlas and Vercel:
- No connection exhaustion or sustained wait-queue timeout.
- No 5xx spikes, unplanned 429 responses, memory exhaustion or function timeouts.
- No duplicate study sessions when k6 retries the same idempotency key.
- No duplicate activity entries for repeated progress status writes.
- Dashboard, roadmap and study totals match the staging records.

The k6 scripts do not exercise exam submission because the inspected API route set contains no exam-submission endpoint. Add that journey only after an actual backend exam API exists; do not invent a test URL.

Record the exact branch commit, deployment, test duration, VU stages, Atlas tier/region, Vercel plan/region and k6 summary with each accepted test run. A successful 1,000-VU run on staging is the evidence required before claiming support for 1,000 concurrent students.
