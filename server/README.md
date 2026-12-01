# FORMI Admin CMS

The existing public website and its presentation files remain unchanged. The admin CMS is isolated under `server/admin` and `/admin`; legacy `data.js` and `journal-data.js` remain in place as fallback/source snapshots. No public page consumes CMS data in this phase.

## Requirements and local setup

- Node.js 20+ and PostgreSQL 14+.
- `npm install`; create a PostgreSQL database/user with least-privilege access.
- Copy `.env.example` to `.env`; configure `DATABASE_URL` and a unique `SESSION_SECRET` (32+ characters). Never commit `.env`.
- Apply schema: `npm run migrate`.
- Optional initial import (preserves the static files): `npm run content:import`.
- Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (14+ characters) in the process environment and run `npm run admin:create`; remove those bootstrap values afterwards.
- Start with `npm start`; open `http://localhost:3000/admin/login`.
- Run tests with `npm test`.

The initial import marks the existing legacy projects as published. Run it once when initializing an empty database; subsequent imports update matching legacy records and retain admin-managed fields/status.

## Admin features

- Session-protected dashboard at `/admin` and public sign-in page at `/admin/login`.
- Admin-only dashboard statistics and project list.
- Project create, read, update, delete, draft, publish, featured flag, ordering, SEO fields, and normalized category/service/media relationships.
- JPEG, PNG, and WebP uploads (10 MB maximum), MIME/signature checks, randomized server-side names, PostgreSQL media metadata, and authenticated image delivery.
- Project edits and their relationships are written transactionally. Project deletion cascades project links; uploaded media is retained for reuse.

## Security and operations

The server uses HttpOnly, SameSite=Strict session cookies (Secure in production), PostgreSQL-backed sessions, CSRF tokens on state-changing requests, a login rate limit, helmet headers, parameterized SQL, and restrictive upload types. Deploy behind HTTPS, configure `TRUST_PROXY=true` only behind a trusted HTTPS reverse proxy, back up PostgreSQL and uploaded files, and keep the database and upload volume persistent. `.env.example` documents required configuration.

The dashboard is intentionally separate from public pages. No change has been made to public HTML, existing CSS/animations, `data.js`, or `journal-data.js`; public integration is explicitly deferred.
