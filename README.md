# Homelab Dashboard

A self-hosted browser homepage and service monitor for one administrator. Launch services and
bookmarks from **Home**, organize your week in **Work**, and check your lab in **Operations**.

![Version](https://img.shields.io/badge/version-0.8.7-2dd4bf)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Install](docs/INSTALL.md) · [Screenshot gallery](docs/FEATURES.md) · [Changelog](CHANGELOG.md) ·
[GitHub releases](https://github.com/Kobii-git/homelab-dashboard/releases)

![Home dashboard with a search box, bookmark folders, and grouped service cards](docs/screenshots/home.png)

_Screenshots show a disposable instance with fictional bookmarks, notes, and monitoring data._

## What you can do

| Feature | What it does |
| --- | --- |
| [Home launchpad](docs/FEATURES.md#home-launchpad) | Search the web, open your favorite bookmarks, and launch services from grouped cards. Customize the layout, background, and sidebar shortcuts. |
| [Work workspace](docs/FEATURES.md#work-workspace) | Keep a separate set of bookmarks and notes, capture daily timesheet notes with weekly history, and use a focus timer. |
| [Bookmark manager and Notes](docs/FEATURES.md#bookmark-manager) | Import browser bookmarks with a preview, organize nested folders, track reading, and export to HTML or JSON. Search saved notes by workspace. |
| [Operations and service checks](docs/FEATURES.md#operations) | View uptime, recent heartbeat history, latency, and check failures. Manage HTTP, TCP, ping, and TLS certificate checks in Services. |
| [Read-only integrations](docs/INTEGRATIONS.md) | Add Glances, OPNsense, TrueNAS, and custom JSON widgets. Optionally show personal context, weather, releases, media, or an AI Command Briefing. |
| [Trusted-device access](docs/BROWSER_HOME.md#save-the-dashboard-on-a-trusted-device) | Reopen cached dashboard data sooner over trusted HTTPS and optionally unlock a read-only offline copy for selected links and saved text. |
| [Settings and portable backups](docs/FEATURES.md#settings-and-backups) | Configure workspaces and integrations, export or restore configuration, and inspect Runtime Health. An opt-in status page can show aggregate counts or service health. |

## Quick start

Run the dashboard on a trusted LAN, VPN, or private mesh. Use HTTPS through a reverse proxy for
regular use. Direct internet exposure is unsupported and the optional status page starts disabled.

Install Git, Bash, OpenSSL, Docker Engine or Docker Desktop, and the Docker Compose plugin on the
Docker host. Clone the repository and build from source for an existing private HTTPS proxy.

```sh
git clone https://github.com/Kobii-git/homelab-dashboard.git
cd homelab-dashboard
./scripts/install-docker.sh --https-proxy
```

Provide the exact HTTPS origin and the proxy source CIDR as seen by the container. After the installer
reports the service healthy, run `docker compose exec dashboard node dist/server/setup-code.js` on
the Docker host. Open the configured URL and enter the code with your chosen username and password.
Follow the [first-run steps](docs/INSTALL.md#first-run-and-checks) to verify the dashboard and add
your first service.

The [installation guide](docs/INSTALL.md) also covers pulling a signed AMD64 or ARM64 image from
GHCR, initial setup over private LAN HTTP, updates, and recovery. Use the
[secure deployment checklist](docs/SECURE_DEPLOYMENT.md) before configuring live integrations.

## Documentation

| Topic | Guide |
| --- | --- |
| Browser homepage, customization, and offline use | [Browser home](docs/BROWSER_HOME.md) |
| Private HTTPS and VPN access | [Caddy with DNS-01](docs/PRIVATE_HTTPS.md) · [OPNsense WireGuard](docs/OPNSENSE_WIREGUARD.md) |
| Health checks and optional providers | [Monitoring and integrations](docs/INTEGRATIONS.md) · [SIEM forwarding](docs/SIEM.md) |
| Configuration exports and full SQLite recovery | [Backup and restore](docs/BACKUP_AND_RESTORE.md) |
| Development and local validation | [Contributing](CONTRIBUTING.md) |
| Image channels, signatures, and release procedure | [GitHub operations](GITHUB.md) |

## Development and support

The app uses React, TypeScript, Fastify, and SQLite through Prisma. For local development, use
Node.js 22 and follow the [contributor setup](CONTRIBUTING.md#development-setup).

Project code is licensed under the [MIT License](LICENSE). Dependencies, icons, provider logos, and
API data have their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md).

See [Support](SUPPORT.md) for questions and bugs, [Security](SECURITY.md) for private vulnerability
reports, and [Privacy](PRIVACY.md) for information about stored data and optional providers. Use
synthetic or redacted data in any GitHub issue, screenshot, or log.
