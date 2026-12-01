# FORMI backend foundation (Node.js, Express, PostgreSQL)

This backend is a separate foundation for the existing static public site. It does not replace public pages or alter their CSS, animation, typography, URLs, project records, journal records, or images. At this stage it provides PostgreSQL migrations, admin account bootstrap, and a protected session-authentication API; CMS content endpoints and dashboard UI are later phases.

## Requirements

- Node.js 20 or newer
- PostgreSQL 14 or newer

## Local setup

1. Install dependencies: `npm install`.
2. Create a PostgreSQL database and user with least-privilege access.
3. Copy `.env.example` to `.env`; set `DATABASE_URL` and a random `SESSION_SECRET` of at least 32 characters. Never commit `.env`.
4. Apply schema: `npm run migrate`.
5. Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 14 characters) in the process environment, then run `npm run admin:create`. The command stores only a bcrypt hash. Remove the bootstrap credentials from the environment afterward.
6. Start the API: `npm start`.

The API listens on `PORT` (default 3000). Set `NODE_ENV=production` behind HTTPS in deployment. If TLS terminates at a trusted reverse proxy, set `TRUST_PROXY=true`; do not enable this unless the proxy is controlled. For managed PostgreSQL that requires TLS, configure `PGSSL=true` and provide a valid CA configuration through the deployment platform.

## Authentication API

- `GET /api/health` — service/database readiness (does not reveal database details).
- `GET /api/admin/csrf` — establishes a session and returns a request token.
- `POST /api/admin/login` — JSON `{ "email": "...", "password": "..." }` with `X-CSRF-Token` header.
- `GET /api/admin/me` — protected current-admin endpoint.
- `POST /api/admin/logout` — protected endpoint with `X-CSRF-Token` header.

Use same-origin requests with cookies enabled (`credentials: 'same-origin'`). Do not enable permissive CORS for the admin API. Session cookies are HttpOnly, SameSite=Strict, eight-hour rolling sessions, and Secure in production. Login attempts are rate-limited; credentials are checked server-side; SQL uses parameterized queries.

## Migrations and rollback

Migration files are applied once in lexical order and recorded in `schema_migrations`; each migration runs in a transaction under a PostgreSQL advisory lock. Back up the database before applying schema changes in production. Do not remove legacy static files (`data.js`, `journal-data.js`, or `assets/images`) until imports have been verified and a rollback has been rehearsed. Database backups and media backups must be configured by the hosting operator.

## Current limitations

The public site remains static. No project/journal CRUD, media upload, contact-setting editor, enquiry persistence/CRM, admin screens, or public API integration is included yet. Those features require the hosting/database choice to be deployed and tested, then should be implemented in separate reviewed phases. The first admin user is bootstrapped by an operator; public registration is intentionally not available.
