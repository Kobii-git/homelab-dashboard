# Architecture

The human-facing product boundary and feature overview live in `README.md`. This document maps code
responsibilities and trust boundaries for implementation work.

## Runtime components

- `src/client/main.tsx` starts the React SPA. `src/client/App.tsx` owns setup/authentication state,
  top-level data loading, navigation, and view selection. Home renders independently of current-signal loading; Operations and administrative views are lazy-loaded. Feature views live under
  `src/client/features/`; shared UI and client helpers live under `src/client/components/` and
  `src/client/lib/`.
- `src/server/index.ts` loads validated environment configuration, opens Prisma, resolves the
  runtime cookie secret, creates the Fastify app, and listens on the configured address.
- `src/server/app.ts` is the composition root. It installs security/authentication hooks, registers
  most API routes, performs bounded startup backfills, wires schedulers, and serves the built SPA.
- `src/server/routes/` holds extracted route modules. New route modules must receive dependencies
  explicitly rather than creating hidden global clients.
- `src/server/healthChecks.ts`, `metrics.ts`, `opnsense.ts`, `truenas.ts`, `apiWidgets.ts`, and `aiBriefing.ts`
  implement polling/scheduling domains. `dashboardUtilities.ts` handles fixed-provider Launchpad
  utilities; `homeContext.ts` isolates authenticated calendar, task, mail, media, poster, and
  storage-summary reads.
- `src/server/homepage.ts` owns explicit bookmarks, workspace content, inert browser import, and
  transactional configuration revisions. `homepageBackup.ts` handles allowlisted configuration
  archives and bounded PNG assets, stored in SQLite for atomic replacement.
- `src/client/features/homepage/` owns the everyday Home/Work experience, Google submission,
  ordinary ChatGPT links, local draft protection, and configuration backup controls.
- `src/server/outboundPolicy.ts`, `httpJson.ts`, `connectivity.ts`, and `iconProxy.ts` form the
  outbound-network boundary. Do not bypass them for convenience.
- `src/shared/` owns DTOs and build/version values shared across client and server.
- `prisma/schema.prisma` is the authoritative persistent schema. SQLite is the only supported data
  store.

## Request and data flow

The browser calls the same-origin Fastify API. A global request hook validates production
host/transport, mutation origin, the explicit public-route set, and the signed admin session before
handlers run. Sensitive target, connector, secret-binding, and destructive changes additionally
pass the recent-reauthentication pre-handler.

Fastify handlers validate input with Zod, read/write through Prisma, and return shared DTO shapes.
Background schedulers run due health, host, OPNsense, TrueNAS, API-widget, and optional AI-briefing work. The
dashboard endpoint assembles persisted state and cached samples; fixed-provider weather/release data
and authenticated home context are fetched separately so provider failure does not block the core dashboard.

Homepage, bookmark-export, and settings read snapshots use Prisma batch transactions so their
queries execute together without holding an interactive SQLite transaction across JavaScript
callbacks. Keep each snapshot atomic with its configuration revision. Mutations retain interactive
transactions for revision checks and dependent writes.
Homepage state saves accept `Prefer: return=minimal` for a revision-and-data response; callers
without that header still receive the full bookmark and asset snapshot. The client updates its
shared homepage snapshot from a successful local save. Bookmark upserts and bulk actions accept
the same preference and return changed rows, removed IDs or positions with the previous and final
transaction revisions. Resource triggers can advance the revision multiple times. The client merges
only against a matching base. A conflict triggers a full read. Bulk reorders with `preserveSlots`
permute only the requested live links within one workspace. Legacy requests retain absolute positions.
Bookmark changes refresh Operations only when that view is active.

## Trust boundaries

- **Browser to API:** same-origin cookies and server-side authorization are authoritative; client
  controls are usability only.
- **Reverse proxy to app:** production trusts only configured proxy CIDRs and an exact HTTPS origin.
- **Admin-defined target to network:** DNS resolution, forbidden-address checks, fixed-provider
  allowlists, connection pinning, and bounded responses constrain SSRF and rebinding.
- **Credential to integration:** OPNsense, TrueNAS, personal-context, AI, and API-widget secrets originate in environment
  configuration. Credentialed endpoints require verified HTTPS unless an explicitly surfaced
  emergency override is enabled.
- **Application to SQLite:** `/data` is durable state in Docker. The root filesystem is intended to
  remain read-only.
- **Optional public status:** public exposure is deployment opt-in and must not inherit authenticated
  DTOs or build/runtime detail.

## High-blast-radius areas

- Global hooks and route classification in `src/server/app.ts`.
- Session/password/setup code in `src/server/auth.ts` and `src/server/env.ts`.
- Destination validation and connection pinning in the outbound boundary modules.
- Prisma schema, startup backfills, `SystemConfig` formats, and retention deletion.
- Docker/Compose security settings and the GitHub publishing workflow.
- Shared DTO changes consumed by the SPA, tests, and public-status serialization.

## Product overlay

This is deliberately one trusted administrator on a private LAN/VPN, not a general multi-tenant or
remote-management platform. The README owns the complete in-scope/out-of-scope statement. Expanding
that boundary is a product and threat-model decision, not an incidental implementation choice.

## Browser performance and freshness

The public Home search module activates an inert HTML template independently of the main bundle.
The main entry starts the session and setup reads together before mounting React. Only the initial
mount consumes this pair. Login, setup completion and retries request fresh results. The public
field stays interactive until Home or the recovery screen takes over its query, focus and selection
in memory. Private navigation waits for both checks. The command palette reads non-deleted bookmarks
from the shared snapshot.
The client requests `Prefer: omit-bookmarks` on the summary to avoid duplicating that library in
every service refresh. Operations requests `Prefer: favorite-bookmarks` with history and starts
its lazy import at the same time. Default summary and full dashboard responses retain bookmarks.
The smaller HTTPS favorites option stores only a bounded, encrypted projection of favorite bookmark links.
The browser gets a session-derived key and the current homepage revision from an opt-in authenticated
`/api/auth/me` response. The saved revision must match before launch links are shown. The shared
homepage store remains the source for editors and normal refreshes.

A separate opt-in dashboard cache uses versioned IndexedDB records in `lib/deviceCache.ts`.
`startupSession.ts` requests `deviceCache=1` only for a browser with a device marker.
`useDeviceCache` restores authenticated Home and settings only on an exact revision match after
both startup checks. An optional summary preference adds `service-directory=new` or a directory
digest to `omit-bookmarks`. The server separates static groups and service fields from live
signals. It omits the directory only on a digest match. Revision changes during the read prevent
persistence of that result. Store neither raw API responses nor check targets in this directory.
Home, settings and services must have matching persisted revisions for the dashboard save
confirmation. A separate worker message checks that the active worker can retrieve its public
entry files before Settings confirms offline startup. Failed section reads fall back to the
server independently. An invalid session clears the copy, while an indeterminate startup
response keeps private editors closed and preserves the encrypted data.
OfflineDashboard is a separate read-only tree in the entry bundle. It never hydrates the
authenticated store or replays writes. See `docs/BROWSER_HOME.md` for expiry and removal.

`/api/dashboard/summary` shares the full dashboard serializer but omits history queries and arrays. The full dashboard API remains compatible; authenticated resource detail reads supply bounded history for Home inspectors. `/api/build` exposes authenticated build identity, while public `/api/version` remains version-only.

One authenticated coordinator checks configuration revisions and live signals while visible.
Dashboard service and group patches and service-only reorders request `Prefer: return=minimal`.
The server reads both revisions within the write transaction. The client can advance matching
Home and settings snapshots without a download. A different starting revision, a reorder
involving bookmarks, or a legacy response requires fresh snapshots.
Health, revision, build and widget reads have independent deadlines and coalesce repeated focus events after success.
Note drafts live in an authenticated provider keyed by workspace. A completed save only clears the submitted
draft when its value is still current. A different tab's workspace selection applies to future visits. Homepage and settings track their applied revisions independently, deduplicate requests, and preserve dirty editors. Private memory caches clear on logout or detected expiry. Aborted or obsolete responses cannot repopulate them. Public static cache rules classify the actual served file and successful status, including ETag revalidation. HTML fallbacks and errors remain uncached. Build-time JS/CSS compression creates optional Brotli/gzip variants.

The build also emits a versioned public HTML copy and a worker with an integrity-checked list of
entry files. It handles plain root navigation and those exact assets only. API calls, status,
query strings including the explicit update path, and private images bypass the worker. The
authenticated browser can independently reuse selected encrypted PNGs by content ID.
