# FORMI CMS migration — Phase 1 audit and rollout plan

## Scope and safety

This document records the initial repository audit and migration approach. This phase intentionally does not change public HTML, CSS, JavaScript, URLs, animations, typography, or content. The existing public site remains the approved presentation layer.

## Repository audit (branch `final-polish`)

- The repository is a static website; the README says to open `index.html` directly or use a static web server.
- There is no existing server/API, package manifest, database schema, migration system, or authentication implementation at the repository root.
- Project records are in `data.js` as `window.FORMI_PROJECTS` (six current records). Existing project identifiers are used by project links and must be retained during migration.
- Journal records are in `journal-data.js` as `window.FORMI_JOURNAL` (six current records). Keep the existing IDs/slugs and image references.
- Images are stored under `assets/images`.
- The current contact experience is a static page with browser-side JavaScript; there is no verified server-side enquiry persistence or admin-only data store.
- The README itself lists connecting project and journal data to a CMS as a future task.

## Backup and rollback point

The branch was created from the existing repository commit `1d32b321f737e0e08bfbbeb95a49d82c5639b142`. Keep that commit and the current static data files intact as the source-of-truth rollback point until database imports and acceptance checks have passed. Do not remove `data.js`, `journal-data.js`, or existing media as part of the initial migration.

## Findings and decisions needed before backend implementation

A complete secure CMS cannot be safely added as static HTML/JavaScript alone: authentication, protected server routes, secure enquiry storage, image upload validation, and database access must run on a server. Before Phase 2, confirm the intended hosting/runtime and database (for example, Node.js server plus PostgreSQL, or a hosting platform with managed database and object storage). Secrets must be configured in deployment environment variables, never committed.

## Staged implementation

1. **Audit/backup (current):** record current content sources, routes, assets, and rollback point; preserve the public site unchanged.
2. **Backend foundation:** select deployment-compatible server/database, add schema and migrations, secure authentication/session handling, and environment example.
3. **Admin shell:** protected `/admin` experience and useful empty states; keep it separate from public styling and routes.
4. **Projects:** import existing records without changing identifiers or image paths; add draft/publish workflow and CRUD.
5. **Journal:** import current articles and preserve identifiers; add editor and publishing workflow.
6. **Media:** validated uploads, metadata, thumbnails, and reference checks.
7. **Contact settings and enquiries:** server-validated form, persistent submissions, admin-only inbox, status and notes.
8. **Public integration:** switch public data reads only after parity tests; preserve current URLs and visual behavior.
9. **QA and production readiness:** security, accessibility, responsive checks, migration verification, backups, and rollback rehearsal.

## Phase 1 acceptance checks

- Existing public files and content sources remain present.
- No visual/front-end files are changed by this audit phase.
- Implementation does not proceed to database/API work until hosting/runtime requirements are known.
