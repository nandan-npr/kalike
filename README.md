# KALIKE (ಕಲಿಕೆ)

KALIKE is a learning and career platform with a React/Vite frontend and an Express, TypeScript, and MongoDB backend. The existing page structure, visual design, 49 roadmap entry points, interactive roadmap diagrams, and student/admin screens are retained and connected to API-backed data.

## Requirements

- Node.js 22.12 or later (Node 22 LTS recommended)
- MongoDB Atlas access to the existing cluster named `Career`
- The Atlas database user must have `readWrite` on the `kalike` database

The backend explicitly selects and checks the database name `kalike`. It does not read or write `career_readiness`. Atlas permissions cannot be inspected from this source tree; confirm them in Atlas before starting the API:

1. Open **Security → Database Access** in the Atlas project that owns `Career`.
2. Edit the database user used by KALIKE.
3. Grant **Specific Privileges → `readWrite` → `kalike`**, then save.
4. Keep the existing cluster and database configuration for `career_readiness` unchanged.

## Local setup

Install both applications' dependencies from the project root:

```powershell
npm install
npm --prefix server install
Copy-Item server/.env.example server/.env
```

Edit `server/.env` locally. Do not commit it or send its values in chat. Set:

- `MONGODB_URI` to the connection URI for the existing `Career` cluster and its existing database user. Use the cluster host from Atlas and leave the database path empty or set it to `kalike`; Mongoose also forces the database name to `kalike`.
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to different random values of at least 32 characters.
- `FRONTEND_ORIGIN` to the frontend origin, normally `http://localhost:5173`.
- `CLIENT_BASE_URL` to the same origin for password-reset links.
- `PRIVATE_UPLOAD_DIR` to a private local directory (the default is `server/private_uploads`, which is git-ignored).
- SMTP variables when email delivery is configured. Set `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASSWORD` together; set `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM` for the provider. For Gmail, use the full Google account email for `SMTP_USER`, its 16-character App Password for `SMTP_PASSWORD`, and the same account or a verified Gmail send-as alias for `SMTP_FROM`. Set `CONTACT_TO` to the KALIKE team inbox to enable contact-form delivery. The backend loads `server/.env` independently of the shell's working directory. Run `npm --prefix server run mail:check` to safely verify SMTP authentication and send a one-time diagnostic message to `CONTACT_TO`; the command never prints credentials or recipient addresses. All email variables are documented in `server/.env.example`.

Password reset is deliberately unavailable until SMTP is configured. The API reports this instead of claiming an email was sent. No real password-reset email delivery has been verified in this repository.

The contact form uses the same SMTP transport. It remains unavailable until SMTP is configured and `CONTACT_TO` is set. The submitted address is used as Reply-To; `SMTP_FROM` remains the sender.

## Deploy on Vercel

The root `vercel.json` deploys Vite and Express as two Vercel Services on one domain. `/api/*` is routed to the Express service and all other paths are routed to the Vite frontend, so the frontend keeps its relative `/api/v1` URL. The Express service uses the existing API routes, cookie authentication, CORS checks, and startup database connection.

Use Node.js 22 for the backend. In the Vercel project, set production environment values for `NODE_ENV=production`, `MONGODB_URI`, distinct `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`, `FRONTEND_ORIGIN`, `CLIENT_BASE_URL`, and the SMTP keys listed in `server/.env.example`. Set `FRONTEND_ORIGIN` and `CLIENT_BASE_URL` to the project's production HTTPS origin. Keep the Atlas URI, JWT secrets, and SMTP password as Vercel secrets; do not add either `.env` file to Git. The API still selects only the existing `kalike` database.

Resume files need durable private storage in a serverless deployment. Create a **private** Vercel Blob store and connect it to this Vercel project, then set `RESUME_STORAGE=vercel-blob` in Vercel. Vercel injects the store connection at runtime. Resume uploads remain behind the existing student authentication and ownership checks. Local development continues to use `PRIVATE_UPLOAD_DIR`.

After setting the production environment, deploy the project root with the Vercel CLI or connect the existing GitHub repository to Vercel. The backend health check is `/api/v1/health`; it reports database availability without exposing configuration values.

To configure Gmail locally without entering credentials in chat, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\server\scripts\configure-gmail-smtp.ps1` from the project root. It asks for the Gmail account, a contact destination, and a hidden App Password prompt, then updates only the SMTP-related keys in `server/.env`. After the backend restarts, run `npm --prefix server run mail:check` to verify Gmail and send one diagnostic email to the configured destination.

Start the API and frontend in separate terminals:

```powershell
npm run dev:server
npm run dev
```

The API listens on port `3001` by default; the Vite development server proxies `/api` to it. Check `http://localhost:3001/api/v1/health` for API and database status.

## Roadmap catalog

The checked-in frontend catalog remains the initial source of truth: 21 career roadmaps and 28 individual skill roadmaps. The seed command imports those catalog records and canonical shared topics into `kalike`:

```powershell
npm run seed:roadmaps
```

The seed is repeatable and refreshes the catalog records. It does not create job listings or HR contacts. Student progress is stored once per student and canonical topic; only the student can select Locked, Available, In Progress, or Completed.

## First administrator

There is no public administrator registration. After configuring the Atlas URI and permissions, create a new admin account from the project root. In PowerShell, set these variables for the current terminal only, then run the setup command:

```powershell
$env:KALIKE_ADMIN_EMAIL = 'admin@example.com'
$env:KALIKE_ADMIN_NAME = 'KALIKE Administrator'
$env:KALIKE_ADMIN_PASSWORD = Read-Host 'Choose an admin password (at least 12 characters)'
npm run create:admin
```

The setup command refuses to elevate an existing account. Clear the variables after setup with `Remove-Item Env:KALIKE_ADMIN_EMAIL, Env:KALIKE_ADMIN_NAME, Env:KALIKE_ADMIN_PASSWORD`.

## Jobs and HR contacts

The public API returns only active, published jobs with a verification date and only verified HR contacts. The original project records remain in `server/src/data/recruitmentSeed.ts`; the 2026-12-19 validated batch is stored in `server/src/data/validatedRecruitmentBatch.json`. The supplied archives are preserved under `docs/recruitment/batches/`, and the validation decisions and review queue are recorded in `docs/recruitment/validation-report.md`. The reviewed batch contains 6 employer-confirmed vacancies and 40 contacts with publicly confirmed email addresses. Other records remain in the review report and are not published.

To preview without writing in PowerShell, set `$env:KALIKE_RECRUITMENT_DRY_RUN = 'true'`, run `npm --prefix server run populate:recruitment`, then clear it with `Remove-Item Env:KALIKE_RECRUITMENT_DRY_RUN`. Run `npm --prefix server run populate:recruitment` with that variable unset to add reviewed records to the `kalike` database using the existing enabled admin account for audit fields. The importer is add-only and idempotent: it deduplicates jobs by normalized company, role and location, and contacts by normalized person and company. It preserves existing records, stores verification sources, email type, location and review notes, and refuses to use another database. It does not create an admin account. Recheck live employer postings before repeating the import later, since openings can close.

Admins can manage jobs and contacts in the UI. Job postings require HTTPS application and source URLs; source URLs and verification notes are retained. Only active, verified, published jobs with an unexpired deadline appear publicly. Employment types include Full-time, Internship, Apprenticeship, and Not specified when the employer omits that detail. HR records retain email classification, public profile/source URLs, location and verification notes. Shared HR and recruitment inboxes are distinguished from individual addresses. Never guess an email, invent an opening, or mark expired information active.

## API

All endpoints are versioned under `/api/v1`. Endpoint methods, access levels, and the main response shapes are documented in [server/API.md](server/API.md).

## Checks

The automated tests use isolated in-memory MongoDB instances. They do not connect to Atlas or touch either Atlas database.

```powershell
npm run lint
npm run build
npm run build:server
npm run test:server
npm run test:e2e
```

Playwright browser tests start their own frontend and temporary in-memory API, then use Playwright's bundled Chromium. They create only temporary test accounts and test job/contact records.


## Scale-readiness

Connection-pool, shared rate-limit, progress-write and study-session retry safeguards are documented in [the 1,000-user staging test plan](docs/scalability/1000-concurrent-users.md). Capacity is not certified until the staged k6 test passes on a production-like staging stack with the matching Atlas region and plan.
