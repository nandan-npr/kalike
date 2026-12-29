# KALIKE API v1

Base path: `/api/v1`. Unless noted, successful JSON responses use `{ "data": ... }`; list endpoints also return pagination in `meta`. Errors use `{ "error": { "code": "...", "message": "..." } }`.

Authentication uses HTTP-only access and refresh cookies. Send requests with credentials enabled. Student routes require a student session; `/admin` routes require an admin session. Normal registration always creates a student. All request bodies are validated before database writes.

## Health

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health/live` | Public | Process liveness; does not wait for MongoDB |
| GET | `/health` | Public | API and database readiness; includes the connected database name |

## Authentication

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Create student, profile, optional resume, and session. JSON fields: `fullName`, `email`, `mobile`, `collegeName`, `password`; optional multipart file field `resume`. |
| POST | `/auth/login` | Public | Student sign-in using `email` and `password`. |
| POST | `/auth/admin/login` | Public | Admin sign-in using `email` and `password`. This route only authenticates users whose stored role is `admin`. |
| POST | `/auth/refresh` | Refresh cookie | Rotate the refresh token and renew the access cookie. |
| POST | `/auth/logout` | Signed in | Revoke the current session and clear cookies. |
| GET | `/auth/me` | Signed in | Restore the current user and student profile (admin profile is `null`). |
| POST | `/auth/forgot-password` | Public, rate limited | Accept `{ "email": "..." }`; returns the same accepted response for known and unknown accounts. Requires SMTP configuration to send. |
| POST | `/auth/reset-password` | Public, rate limited | Consume `{ "token": "...", "password": "..." }`; reset token expires after 30 minutes and is single use. |
| POST | `/auth/change-password` | Signed in | Accept `{ "currentPassword": "...", "newPassword": "..." }`; revokes sessions and requires sign-in again. |

Passwords must be at least 10 characters and no more than 72 UTF-8 bytes. Admin setup requires a 12 character minimum.

Login failures are limited by normalized account email: 10 student failures or 8 admin failures per 15 minutes. A successful sign-in clears that account's counter. General traffic is limited to 150,000 requests per IP per 15 minutes to accommodate heavy shared-network traffic; registration/password-reset routes also have separate IP-based limits so shared campus networks are less likely to block ordinary sign-ins. Registration is limited to 5 attempts per email and 500 per IP per hour. Password-reset requests are limited to 4 per email and 30 per IP per hour; reset-token submissions are limited to 10 per token and 50 per IP per hour. When Upstash Redis credentials are configured, these counters are shared across serverless instances; during a Redis outage, the limiter falls back to per-instance memory and logs a warning.

## Contact form

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/contact` | Public, rate limited | Send `{ "name": "...", "email": "...", "subject": "...", "message": "..." }` to the KALIKE team. Returns 202 only after the configured SMTP transport accepts the message. |

Name is limited to 120 characters, subject to 160, and message to 5,000. Contact submissions are limited to 5 per IP per 15 minutes. SMTP delivery requires `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and a valid `CONTACT_TO` inbox. Delivery errors return 503 and are not reported as success.

## Student profile and resume

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/profiles/me` | Student | Read contact, education, skills, preferences, and resume ID. |
| PATCH | `/profiles/me` | Student | Update supported profile fields. |
| GET | `/resumes/me` | Student | Get metadata for the signed-in student's resume. |
| POST | `/resumes` | Student | Upload multipart file field `resume`; PDF and DOCX only, up to 5 MB. |
| GET | `/resumes/me/download` | Student | Download the signed-in student's private resume. |
| DELETE | `/resumes/me` | Student | Delete the signed-in student's resume. |

Resume files are signature checked and stored outside public static files. The API never returns a filesystem path and does not provide cross-user resume access.

## Roadmaps and progress

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/roadmaps` | Student | Search/paginate the 49 catalog entries. Query: `page`, `limit`, `kind` (`career` or `skill`), `category`, `search`. |
| GET | `/roadmaps/:slug` | Student | Get roadmap entries, canonical topic details, shared resources, branch links, and diagram connections. |
| GET | `/roadmaps/topics/:canonicalId` | Student | Get canonical topic and active learning resources. |
| GET | `/progress` | Student | Get the student's saved statuses by canonical topic ID. |
| GET | `/progress/roadmaps/:slug` | Student | Get roadmap topic statuses and manually derived completion percentage. |
| GET | `/progress/overview` | Student | Read dashboard stats, saved roadmaps, activity chart and recent learning history. Shared catalogue data is briefly cached per warm instance. |
| PUT | `/progress/topics/:canonicalId` | Student | Save `{ "status": "locked" | "available" | "in-progress" | "completed" }`. |

Each student has one progress record per canonical topic. Progress changes only when the student submits a new status; branches and standalone skill roadmaps reuse the same topic IDs.

## Study planner\n\n| Method | Path | Access | Purpose |\n| --- | --- | --- | --- |\n| GET | `/study/overview` | Student | Read the daily target and today's completed focus sessions. |\n| PUT | `/study/target` | Student | Set `dailyTargetMinutes`. |\n| POST | `/study/sessions` | Student, rate limited | Record a completed session of 60 seconds to 4 hours. Send an optional `Idempotency-Key` header (8–128 allowed characters). Reusing the same key and duration returns the original record with HTTP 200; reusing it with a different duration returns HTTP 409. Each student is limited to 120 session submissions per 15 minutes.\n\n## Jobs

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/jobs` | Public | List active, published, verified, non-expired jobs. Supports `page`, `limit`, `q`, `district`, `city`, `industry`, `experience`, and `type` (`Internship` or `Full-time`). |
| GET | `/jobs/admin` | Admin | Search and filter all records; supports the public filters plus `status`, `published`, and `verified`. |
| POST | `/jobs/admin` | Admin | Create one listing. Requires HTTPS original application and source URLs. |
| POST | `/jobs/admin/import` | Admin | Import an array of 1–100 validated listings. |
| GET | `/jobs/admin/:id` | Admin | Read one listing. |
| PUT | `/jobs/admin/:id` | Admin | Replace editable listing fields. |
| PATCH | `/jobs/admin/:id/status` | Admin | Set `{ "status": "active" | "expired" | "closed" }`. |
| PATCH | `/jobs/admin/:id/verification` | Admin | Set `{ "verified": true | false, "verificationDate": "..." }`. |
| PATCH | `/jobs/admin/:id/publish` | Admin | Set `{ "published": true | false }`. |
| DELETE | `/jobs/admin/:id` | Admin | Delete a listing. |

Job create/update fields: `company`, `title`, `description`, `eligibility`, `requiredSkills`, `district`, `city`, `industry`, `experience`, `employmentType`, `salary`, `deadline`, `applicationUrl`, `source`, `verified`, `verificationDate`, `status`, and `published`. Admin changes are audit logged. A record appears publicly only after it is active, published, verified with a date, and not past its deadline.

## HR contacts

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/hr` | Public | List verified contacts; supports `page`, `limit`, `q`, `company`, and `district`. |
| GET | `/hr/admin` | Admin | Search all contact records. |
| POST | `/hr/admin` | Admin | Create a contact with an HTTPS public verification source. |
| GET | `/hr/admin/:id` | Admin | Read one contact. |
| PUT | `/hr/admin/:id` | Admin | Update contact fields and verification state. |
| DELETE | `/hr/admin/:id` | Admin | Delete a contact. |

HR create/update fields: `name`, `company`, `phone` (optional), `email`, `district`, `verificationSource`, and `verified`. Only verified records appear on the public endpoint. Admin changes are audit logged.

## Admin dashboard

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/dashboard` | Admin | Return record counts and the latest audit actions. |

There is no public admin creation endpoint. Use `npm run create:admin` from the project root with `KALIKE_ADMIN_EMAIL`, `KALIKE_ADMIN_NAME`, and `KALIKE_ADMIN_PASSWORD` set in the local environment.


## Admin Excel imports

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/imports/jobs/preview` | Admin, multipart `file` | Preview an `.xlsx` workbook with flexible job-column headings, validation and duplicate checks. |
| POST | `/imports/jobs/commit` | Admin, multipart `file` | Import valid jobs as active but unverified and unpublished. |
| POST | `/imports/hr/preview` | Admin, multipart `file` | Preview HR contacts; requires name, company, email and HTTPS verification source. |
| POST | `/imports/hr/commit` | Admin, multipart `file` | Import valid contacts as unverified. |
| POST | `/imports/referrals/preview` | Admin, multipart `file` | Preview employee referral rows and validate required identity, company, designation, experience, location and email fields. |
| POST | `/imports/referrals/commit` | Admin, multipart `file` | Import referrals as unverified, unavailable and without consent confirmation. |

Imports scan visible worksheets regardless of worksheet name, accept different column orders and match common heading aliases. Each workbook is limited to 5 MB, 20 worksheets and 500 rows per matching sheet. Duplicate rows are skipped. Only modern `.xlsx` files are supported; legacy `.xls` files must be re-saved as `.xlsx`. Imports never verify or publish jobs, verify HR contacts, or assume employee consent or referral availability.
