# Monitoring and integrations

Start with [Secure deployment](SECURE_DEPLOYMENT.md). Optional credentials belong in the deployment
environment. For Docker, copy the relevant settings from the commented examples under
`services.dashboard.environment` in [docker-compose.yml](../docker-compose.yml) into an operator-owned
Compose override. Use environment variable references for secret values and keep that override and
its secrets out of Git.

Include that file after the supplied Compose files each time you recreate the container. Replace
`operator.override.yml` with the path to your override. For a local build, insert
`-f docker-compose.build.yml` before the override.

```sh
docker compose -f docker-compose.yml -f operator.override.yml up -d --wait
```

## Host metrics

Run Glances on a trusted host. Bind it to a private address and restrict access to the dashboard
host. Add the endpoint under **Settings → Integrations & system → Connections → Host metrics**.

```sh
glances -w --disable-webui --bind YOUR_GLANCES_HOST_PRIVATE_IP
```

The dashboard expects unauthenticated LAN/VPN Glances endpoints and connects without stored credentials.

## OPNsense

Create an OPNsense API key for a least-privileged user with read access to diagnostics, interfaces, routing/gateways, and firmware status. Then set the `OPNSENSE_*` environment variables and restart the dashboard. The integration polls allowlisted read-only API endpoints and stores normalized history for the built-in OPNsense cards. Service import suggestions require administrator confirmation.

## Personal context, media, and storage

Set the relevant environment variables, restart, and then enable modules in **Settings → Integrations & system → Daily tools → Personal context**. Google access is manually provisioned—there is no in-app OAuth or token vault. Calendar requests use `calendar.events.readonly`; Gmail reads only the Inbox label count and never fetches subjects, senders, snippets, or bodies. Todoist returns at most six overdue/today tasks and only links to the service.

For media, add a Plex API widget using the built-in Plex template and `PLEX_TOKEN`, and optionally a Radarr widget using `RADARR_API_KEY`; select those widgets in the daily cockpit settings. TMDB supplies upcoming/trending discovery for the configured region and language. Each provider is cached independently, and provider failure does not block `/api/dashboard` or service launch.

For storage, configure a least-privileged TrueNAS SCALE 25.04+ service account with `pool.query` and `pool.dataset.query` access. The dashboard uses bounded WSS JSON-RPC, retains 1,440 normalized samples, warns at 80%, marks 90% critical, and never exposes the API key. Only TrueNAS operational samples are persisted; calendar, tasks, mail, and media results stay in memory.

## Service health checks

Each automatically monitored service has one **Primary** check that controls its badge, uptime,
heartbeat, latency, Daily Briefing entry, and public status. Additional **Diagnostic** checks retain
their own results but cannot mark the service offline. Promote a different enabled check from
**Settings → Services & checks → Checks**; disabling or deleting the primary intentionally leaves the service Unknown.

A saved service URL creates a managed HTTP check using its exact scheme, port, path, and query.
Host-only services require an explicit TCP port or an explicit Ping choice—ICMP is never assumed.
Use **Test from dashboard** to test DNS, outbound policy, transport, TLS, and response handling from
inside the deployed container before saving a check. HTTP redirects and authentication responses
below 500 count as reachable; 5xx responses and connection failures do not.

TLS verification is always strict for health checks. For private/self-signed web interfaces such as
OPNsense, either install the private CA with `NODE_EXTRA_CA_CERTS` or use a primary TCP check for the
HTTPS port and keep certificate inspection diagnostic. **Settings → Services & checks → Needs review** identifies
existing Ping primaries and automatic services without an enabled primary; it never changes them
without administrator action.

## AI Command Briefing

Set `AI_ENABLED=true`, `AI_MODEL`, and optionally `AI_API_KEY`/`AI_BASE_URL` for any OpenAI-compatible cloud or local endpoint. The briefing receives sanitized dashboard evidence from services, health checks, Daily Briefing, host monitors, OPNsense snapshots, and API widgets, then caches the latest summary in `SystemConfig`. Personal context, media data, and TrueNAS storage snapshots are deliberately excluded from AI evidence.

By default, service URLs, hosts, IP addresses, and check targets are redacted before they are sent to the provider. Set `AI_INCLUDE_TARGETS=true` only if you want the model to see those details. The AI feature is authenticated admin-only, is not exposed on `/status`, and can only summarize or suggest read-only next checks.

## API widgets

API widgets are configured in **Settings → Integrations & system → Connections → API widgets**. Widgets only perform read-only JSON requests, and secrets are read from environment variables by name instead of being stored in SQLite. Each credential is bound to its confirmed normalized origin in non-secret `SystemConfig` metadata, and changing that origin requires recent password confirmation. Only names used by built-in templates or explicitly listed in `API_WIDGET_SECRET_ALLOWLIST` can be attached to requests. Built-in templates currently cover Home Assistant, Proxmox VE, Portainer, AdGuard Home, Pi-hole v6, Jellyfin, Grafana, Prometheus, Sonarr, Radarr, and Plex.

## Weather and release tracking

See [Browser home](BROWSER_HOME.md) for search, bookmarks, and workspace layout.

Configure weather and release tracking in **Settings → Integrations & system → Daily tools → Launchpad utilities**. Weather uses a normalized Open-Meteo location and can display metric or imperial temperatures. Release tracking accepts up to 12 public GitHub repositories in `owner/repository` format; known service templates can suggest repositories, but additions are not persisted until you confirm with **Save utilities**.

Weather and release data are fetched separately from `/api/dashboard`, so provider outages never block service access. Requests use fixed provider hosts, concurrency limits, wall-clock timeouts, and response-size bounds. Location results are cached for 24 hours, forecasts for 15 minutes, and GitHub releases—including repository-level failures—for six hours. Stale cached data is returned when a refresh fails. Utility configuration is non-secret `SystemConfig` JSON and is never included on the public `/status` page.

Enabling weather shares the configured coordinates/timezone with Open-Meteo; enabling releases shares repository identifiers with GitHub. Catalog-icon requests share the selected catalog slug with jsDelivr. API-widget credentials, service metadata, and monitoring targets are not sent to those fixed utility providers.

## Environment reference

| Variable | Required | Description |
|---|---|---|
| `APP_ORIGIN` | Production | Exact browser origin; private HTTP only with `DIRECT_HTTP_LAN=true` |
| `TRUST_PROXY_CIDRS` | HTTPS mode | Exact reverse-proxy source CIDRs trusted for forwarded HTTPS/client information |
| `DIRECT_HTTP_LAN` | No | Explicit private HTTP mode; installer sets `true` until an HTTPS proxy is configured |
| `DASHBOARD_BIND_IP` | Compose/private HTTP | Exact private host IP to bind; default `127.0.0.1` for HTTPS proxy mode |
| `COOKIE_SECRET` | Production | At least 32 random characters; never stored in Git |
| `SETUP_CODE` | No | Legacy first-run override of 12 characters from `A–Z` or `2–9`. See [browser account setup](INSTALL.md#first-run-and-checks). |
| `ADMIN_PASSWORD` | No | Skip web account creation and use this password instead; minimum 12 characters in production |
| `SESSION_MAX_AGE_HOURS` | No | Session lifetime, bounded to 1–720 hours; default `168` |
| `PUBLIC_STATUS_MODE` | No | `disabled`, `aggregate`, or `services`; default `disabled` |
| `ALLOW_INSECURE_INTEGRATIONS` | No | Emergency-only opt-in for HTTP credentials or disabled TLS verification |
| `DATABASE_URL` | No | Prisma SQLite path; default `file:/data/homelab.db` in Docker |
| `NODE_EXTRA_CA_CERTS` | No | In-container path to an operator-mounted private CA PEM bundle |
| `HOMELAB_IMAGE` | Compose | GHCR image reference; use a verified digest in production |
| `PORT` | Direct server launch | HTTP listener port, default `4173`. The supplied Compose file uses port `4173`. |
| `OPNSENSE_ENABLED` | No | Set to `true` to enable the read-only OPNsense integration |
| `OPNSENSE_NAME` | No | Display name for the firewall; default `OPNsense` |
| `OPNSENSE_BASE_URL` | No | OPNsense web/API base URL, for example `https://opnsense.local` |
| `OPNSENSE_API_KEY` | No | OPNsense API key; stored only in environment |
| `OPNSENSE_API_SECRET` | No | OPNsense API secret; stored only in environment |
| `OPNSENSE_TLS_VERIFY` | No | Defaults true; install a private CA with `NODE_EXTRA_CA_CERTS` |
| `OPNSENSE_POLL_INTERVAL_SECONDS` | No | OPNsense polling interval, 15-86400 seconds; default `60` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | No | Manually provisioned Google OAuth credentials for Calendar events and Gmail label counts; environment-only |
| `GOOGLE_CALENDAR_IDS` | No | Comma-separated calendar IDs; default `primary` |
| `TODOIST_API_TOKEN` | No | Todoist personal API token; environment-only |
| `TMDB_BEARER_TOKEN` | No | TMDB API read access token; environment-only |
| `TRUENAS_ENABLED` | No | Set to `true` to enable TrueNAS SCALE 25.04+ read-only polling |
| `TRUENAS_BASE_URL`, `TRUENAS_USERNAME`, `TRUENAS_API_KEY` | When TrueNAS is enabled | Credentialed HTTPS origin and read-only JSON-RPC service account |
| `TRUENAS_POOL` | When TrueNAS is enabled | Pool used for operational health |
| `TRUENAS_MEDIA_DATASET` | No | Preferred dataset for Launchpad capacity; pool capacity is used when omitted |
| `TRUENAS_TLS_VERIFY` | No | Defaults true; TrueNAS requires HTTPS/WSS and a trusted certificate |
| `TRUENAS_POLL_INTERVAL_SECONDS` | No | Polling interval, 15-86400 seconds; default `60` |
| `AI_ENABLED` | No | Set to `true` to enable the authenticated AI Command Briefing |
| `AI_PROVIDER_NAME` | No | Display name for the provider; default `AI` |
| `AI_BASE_URL` | No | OpenAI-compatible API root; default `https://api.openai.com/v1` |
| `AI_API_KEY` | No | Optional provider key; stored only in environment and omitted for local endpoints when unset |
| `AI_MODEL` | Yes, when AI is enabled | Model name sent to the OpenAI-compatible chat completions endpoint |
| `AI_TLS_VERIFY` | No | Defaults true; install a private CA with `NODE_EXTRA_CA_CERTS` |
| `AI_BRIEFING_INTERVAL_SECONDS` | No | AI briefing cache refresh interval, 300-86400 seconds; default `21600` |
| `AI_INCLUDE_TARGETS` | No | Set to `true` to include service URLs, hosts, and check targets in AI evidence; default redacts them |
| API widget secret vars | No | Optional env vars referenced by widget config, such as `HOME_ASSISTANT_TOKEN`, `PLEX_TOKEN`, or `RADARR_API_KEY` |
| `API_WIDGET_SECRET_ALLOWLIST` | No | Comma-separated custom widget secret names. Built-in template secret names are allowed automatically |

Direct internet exposure is unsupported. Keep administration behind the LAN/VPN boundary.
