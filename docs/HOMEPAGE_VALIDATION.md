# Homepage implementation validation

Validation date: 2026-09-24. Reference environment: Apple Silicon, macOS arm64, Node 22.22.3.
All data used for the checks below was disposable. No production deployment, certificates, data,
credentials, DNS records, or remote repository settings were changed.

## Executed checks

**VERIFIED:** `HOMEPAGE_CROSS_BROWSER=1 HOMEPAGE_EDGE=1 npm run validate` passed:

- stale-file checks and all three TypeScript projects;
- 83 Vitest tests across seven files, including prior-schema upgrade, idempotent backfill,
  independent-installation restore, credential preservation, transaction rollback, optimistic
  concurrency, origin/authentication/reauthentication rejection, archive bounds, unsafe paths,
  unsupported versions/references, and PNG validation;
- production build;
- 104 Playwright checks across Chromium, installed Microsoft Edge, Firefox, and WebKit;
- both `npm run audit:production` and `npm run audit:all`: zero reported vulnerabilities.

Each browser project now has an independent temporary database and loopback test server. Earlier
combined runs exposed shared-fixture interference and intermittent stalled requests; the final
isolated-project run passed without retries. Tests cover selected serious/critical axe findings,
keyboard search, modal focus, narrow layouts, 200% CSS zoom, clipboard fallback, provider failure,
configuration download/restore preview, and cross-device note conflicts. This is not a claim of
complete accessibility conformance or hardware browser-zoom coverage.

**VERIFIED:** `docker build -t homelab-homepage-validation .` passed, including clean `npm ci`
for build and production dependencies. The final image passed a production startup/health smoke
with no network, a non-root user, read-only root filesystem, dropped capabilities,
no-new-privileges, and temporary memory-backed data. Public status returned 404 through simulated
trusted-proxy headers. The initial smoke inputs were corrected to satisfy existing proxy-trust and
setup-code validation; no production control was weakened.

**VERIFIED:** the optional Caddy image built locally; `caddy validate --adapter caddyfile` passed
with no network and dummy DNS-token input. `docker compose --env-file /dev/null -f
deploy/private-https/compose.yaml config --quiet` passed with documentation-only environment values.
Task-created image tags were removed after validation.

## Representative bookmark library

**VERIFIED:** a separate, real SQLite benchmark imported 5,000 generated links with folder paths:
preview 39.3 ms, transactional import 681.5 ms, snapshot read 45.6 ms, and HTML export 43.2 ms.
The serialized snapshot was about 1.54 MB. The disposable database was removed afterwards.

Browser measurements use a deterministic 5,000-link response fixture and the actual rendered
filter/pagination controls. The library renders 60 rows per page. These are single local
interaction measurements including automation overhead, not percentile or network-latency claims.

| Browser | Search/filter | Next page and scroll into view |
|---|---:|---:|
| chromium | 29.3 ms | 35.9 ms |
| edge | 28.4 ms | 49.3 ms |
| firefox | 27.3 ms | 108.6 ms |
| webkit | 32.1 ms | 84.4 ms |

## Implementation decisions and remaining rollout checks

- **VERIFIED:** uploaded backgrounds are bounded RGB/RGBA PNGs stored in SQLite. Database and
  asset replacement share one transaction, avoiding partial filesystem asset moves.
- **VERIFIED:** portable archives exclude credential values, administrator authentication,
  histories, deployment security settings, and environment-managed integrations. Restore retains
  destination authentication and disables restored monitoring/API widgets. Full disaster recovery
  still uses the operator runbook.
- **DECLARED:** trusted LAN/VPN HTTPS requires the chosen domain, scoped DNS token, private DNS,
  proxy addresses, VPN routing, and separately authorized deployment. Actual certificate issuance,
  renewal, LAN/VPN sign-in, and external-network isolation have not been tested here.
- **UNKNOWN:** actual Safari behavior remains unverified because its remote automation setting is
  disabled; WebKit passed. Brave is not installed, so its branded-browser smoke remains outstanding.
  No browser settings were changed to enable automation.
- **DECLARED:** publication-only Gitleaks/Trivy/ZAP/SBOM/signature workflow stages were not executed
  locally. They remain release gates; no image was published and no commit or push was made.
- **VERIFIED:** changes were reviewed against the saved pre-task tracked-file diff. Existing user
  changes remain in the working tree. The 50 optional ideas remain a review backlog rather than
  implementation commitments.

See [browser setup](BROWSER_HOME.md), [private HTTPS](PRIVATE_HTTPS.md),
[backup and recovery](BACKUP_AND_RESTORE.md), and the [optional backlog](HOMEPAGE_BACKLOG.md).

## Performance follow-up (2026-10-04)

**VERIFIED:** `HOMEPAGE_CROSS_BROWSER=1 npm run validate` passed all TypeScript projects,
114 Vitest tests across 13 files, the production build, and 186 Playwright tests across Chromium,
Firefox, and WebKit. Both npm audits reported zero vulnerabilities; notices and stale-file checks
also passed.

**VERIFIED:** the initial JavaScript entry decreased from 523,344 to 386,429 bytes (26.2%).
The build retains originals and generates 24 smaller compressed JS/CSS variants; the entry is
118,141 bytes with gzip and 101,345 bytes with Brotli. Home requests no Operations, Settings,
or administrative editor chunks. The synthetic service fixture with 60 history results produces
a summary payload less than half the full dashboard payload, with identical current signals.

Private data stays in memory and clears on logout/session expiry. The refresh tests cover shared
reads, hidden tabs, unchanged revisions, obsolete replies, failed reads, and saved revisions
overtaking an older revision check. Update checks cover build identity, draft confirmation,
explicit discard/reload, and unavailable lazy chunks. Responsive, keyboard, focus, contrast,
reduced-motion, and normal-motion scenarios remain covered. No browser settings were changed.

**VERIFIED:** three local repetitions per browser measured navigation to usable Google search
with normal motion and a fresh authenticated browser context for each cold/warm pair. Bookmark
measurements use the deterministic 5,000-link fixture, 60 rendered rows, and three filter/paging
repetitions. Request counts are observed browser request events through usable search, including
cache hits where the engine reports them; they are not counts of wire downloads.

| Browser | Cold / warm startup median | Cold / warm request median | 5,000-link filter / paging median | Interaction requests |
|---|---:|---:|---:|---:|
| Chromium | 104.0 / 37.9 ms | 20 / 20 | 17.8 / 39.6 ms | 0 |
| Firefox | 149.7 / 87.3 ms | 20 / 13 | 30.8 / 77.9 ms | 0 |
| WebKit | 202.5 / 52.9 ms | 20 / 20 | 29.3 / 79.7 ms | 0 |

These small headless samples establish a repeatable diagnostic baseline, not a production latency
guarantee or evidence of a startup timing improvement. Earlier local probes recorded Chromium
88 / 36 ms and Firefox 131 / 75 ms; the reduced bundle size and independent loading are verified,
but the reported intermittent Firefox stalls remain **UNKNOWN** and were not reproduced here.
The browser tests attach raw samples as `startup-performance.json` and `bookmark-performance.json`.

**VERIFIED:** a disposable compiled-server production startup/health smoke and optional private
HTTPS Compose configuration parsing passed. Local `docker build` checks for the dashboard and
`deploy/private-https` passed. The dashboard image passed production startup/health with a non-root
user, read-only root, dropped capabilities, and no-new-privileges; data was temporary memory-backed
storage. `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile` passed in the pinned
proxy image, offline with synthetic DNS-token input.

**VERIFIED:** the live Caddy test retained the supplied encoding/proxy routes and used a disposable
internal CA in an isolated Docker network. Certificate verification remained enabled. Authenticated
JSON negotiated gzip/zstd; gzip JSON and static asset decompression matched identity responses.
`Vary: Accept-Encoding` and private `no-store` remained present. Authentication, large mutation
responses, and bookmark exports stayed uncompressed. Test containers, their network, certificates,
databases, and local image tags were removed. Actual external DNS certificate issuance and LAN/VPN
deployment remain separate rollout checks. No schema migration, dependency change, commit, push,
publication, or deployment is included.
