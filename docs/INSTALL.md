# Install Homelab Dashboard

Homelab Dashboard runs as one Docker container for one administrator on a trusted LAN, VPN, or
private mesh. Use HTTPS for regular access. See [Secure deployment](SECURE_DEPLOYMENT.md) for the
reverse-proxy contract and launch checklist.

## Prerequisites

- A Docker host with Docker Engine or Docker Desktop and the Docker Compose plugin.
- Git for cloning, plus Bash and OpenSSL for the bundled installer. For a released version, get
  the files from that version's source archive or check out its Git tag before running the installer.
- Cosign if you plan to verify and use a prebuilt image.
- For HTTPS, an existing reverse proxy with a trusted certificate and an address that can reach
  the dashboard. See [Private HTTPS](PRIVATE_HTTPS.md) for a standalone Caddy deployment option.

```sh
git clone https://github.com/Kobii-git/homelab-dashboard.git
cd homelab-dashboard
docker compose version
```

## Build from source with HTTPS

```sh
./scripts/install-docker.sh --https-proxy
```

Enter the exact browser origin and the proxy source CIDR as seen by the dashboard container. The
installer writes an owner-only `.env`, generates missing first-run secrets, binds host port 4173
to loopback, and waits for the local image to become healthy. Configure the proxy to send the
original Host, forwarded client address, and `X-Forwarded-Proto: https`. A host-based proxy can
reach the mapping at `127.0.0.1:4173`. For a standalone proxy container, follow the
[private HTTPS guide](PRIVATE_HTTPS.md).

## Use a prebuilt image with HTTPS

1. Run `./scripts/install-docker.sh --https-proxy --configure-only` to prepare `.env`.
2. Obtain the digest from a successful [GitHub Actions build](https://github.com/Kobii-git/homelab-dashboard/actions/workflows/docker.yml)
   and verify it with Cosign. Put the verified `ghcr.io/kobii-git/homelab-dashboard@sha256:…` reference
   in `.env` as `HOMELAB_IMAGE`. The workflow publishes Linux AMD64 and ARM64 images. For a private
   package, sign in with package-read access. See [image access and verification](../GITHUB.md#verify-before-deploying).
3. Configure your reverse proxy as described above, then run:

   ```sh
   docker compose config --quiet
   docker compose pull dashboard
   docker compose up -d --wait
   ```

Use the base Compose file for prebuilt images. The installer without `--configure-only` uses the
local build override.

## Start on a trusted LAN without a proxy

```sh
./scripts/install-docker.sh --lan-http
```

On Linux, the installer can detect the host's private IPv4 address. If it needs to prompt, enter the
private address assigned to the Docker host. It will print the configured URL on port 4173. This
mode sends credentials and session cookies over HTTP. Restrict access to the trusted network and
keep port 4173 off the internet. Run the HTTPS installer when your proxy is ready. It reuses the
existing data volume and administrator.

## First run and checks

1. Open the exact origin in `APP_ORIGIN`. Read `SETUP_CODE` locally from your private `.env` and
   enter it in the setup form to create the administrator. If you deliberately supplied
   `ADMIN_PASSWORD`, sign in as `admin`.
2. After creating the administrator, set `SETUP_CODE=` in `.env`. Apply the change with
   `docker compose up -d --force-recreate --wait` for a prebuilt image, or rerun the installer in
   the same mode for a local build.
3. Run `docker compose ps` and check that the dashboard is healthy. Visit `/api/health` at the same
   origin to check liveness, or `/api/version` to check the package version. For integration and
   security readiness, open **Settings → Integrations & system → Account & runtime → Runtime Health**.
4. Open **Services → Manage services** to add your first destination. Use **Test from dashboard**
   when configuring its check.
   See [service health checks](INTEGRATIONS.md#service-health-checks).

If setup fails, check `docker compose logs --tail=100 dashboard` and confirm that the configured
origin, bind mode, and proxy agree. Keep `.env`, setup codes, and unredacted logs private. If a fresh
instance has a cookie secret but no setup code, generate a new 12-character code from `A–Z` and
`2–9` or configure an administrator password using your deployment secret store.

## Update and recover

Back up the SQLite database before each upgrade and retain the current image digest and deployment
configuration. The `homelab-dashboard-data` named volume holds SQLite state and uploaded assets.
Removing the volume deletes that data.

- **Prebuilt image.** Verify the new digest, update `HOMELAB_IMAGE` in `.env`, and rerun
  `docker compose pull dashboard` and
  `docker compose up -d --force-recreate --wait --remove-orphans`.
- **Local build.** Update the checkout to the desired version, retain `.env`, and rerun the
  installer in the same mode.
- **Recovery.** Confirm sign-in and check Runtime Health after an update. Container startup applies
  the current Prisma schema. Keep the pre-upgrade database available because swapping an image alone
  may leave incompatible database changes. Follow the [backup and restore runbook](BACKUP_AND_RESTORE.md)
  for a full recovery and for the separate in-app configuration ZIP.
