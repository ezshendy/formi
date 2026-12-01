# FORMI backend foundation (Node.js, Express, PostgreSQL)

This backend is being introduced alongside the existing approved static site. Public pages, CSS, animation, typography, routes, and legacy data files remain unchanged during the foundation and import stages.

## Requirements and local setup

- Node.js 20+ and PostgreSQL 14+.
- `npm install`; create a PostgreSQL database/user with least-privilege access.
- Copy `.env.example` to `.env`; configure `DATABASE_URL` and a unique `SESSION_SECRET` (32+ characters). Never commit `.env`.
- Run `npm run migrate` to apply schema migrations once.
- Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (14+ characters) in the process environment; run `npm run admin:create`, then remove those bootstrap values.
- Run `npm start` to start the API.

## Existing content import

After migrations, run `npm run content:import`. It loads `data.js` and `journal-data.js` in a restricted Node VM, imports project/article records and their known categories/services/media references transactionally, and is safe to rerun by legacy IDs. It does not delete or rewrite the source files or image assets. Review imported rows and compare counts/content before switching the public website to database-backed reads.

Some legacy data fields are retained in `legacy_payload` so no information is discarded while the normalized fields and relationships are being mapped. Image records refer to existing `assets/images/...` paths; this importer does not upload files or create new image variants.

## Authentication API

- `GET /api/health`
- `GET /api/admin/csrf`
- `POST /api/admin/login` with JSON email/password and `X-CSRF-Token`
- `GET /api/admin/me` (protected)
- `POST /api/admin/logout` (protected, CSRF token required)

Use same-origin requests with cookies enabled. Do not configure permissive CORS. Session cookies are HttpOnly and SameSite=Strict, with Secure enabled in production. Deploy behind HTTPS. Login attempts are rate limited, passwords are bcrypt hashed, and SQL parameters are bound.

## Rollback and current limitations

Back up the database before applying production migrations. Keep the original static files and existing commits as rollback sources until parity and acceptance tests pass. Configure database and media backups with the hosting provider.

This is not yet a complete CMS: dashboard screens, CRUD APIs, upload/optimization, contact settings UI, enquiry submission/CRM, public API integration, and production deployment are still outstanding. Do not expose this backend publicly as a production CMS until those stages, security review, and acceptance tests are complete.
