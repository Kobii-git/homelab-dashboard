# GitHub operations

## Canonical repository and history

[Kobii-git/homelab-dashboard](https://github.com/Kobii-git/homelab-dashboard) is the
canonical repository. Public source can be cloned over HTTPS; write access requires authentication:

```sh
git clone https://github.com/Kobii-git/homelab-dashboard.git
cd homelab-dashboard
```

`main` contains the current application and publishes the stable image channel. `beta` is retained
as the prerelease branch. Historical branches and tags keep their original commits; merely importing
an old branch does not modernize its workflow or publish a new image. Promote changes through normal
merges after validation. Never force-push migrated history or overwrite existing tags.

The former Gitea/Forgejo workflow and insecure registry builder configuration have been retired from
the current tree. The source repository can remain available for historical audit until its owner
has checked administrative metadata and completed cutover. Do not remove a working deployment or its
data volume as part of changing Git hosting.

## GitHub Actions and private images

`.github/workflows/docker.yml` is the canonical publication pipeline. Pushes to `main`, `beta`, and
`v*` tags run the existing validation and security gates before publication. Actions and scanner
images remain pinned. A separate read-only validation job must pass before the publishing job starts. Fork pull requests
use `.github/workflows/pull-request.yml` without secrets, package writes or OIDC. Checkout does not
persist credentials. The publishing job uses `GITHUB_TOKEN` with package-write permission; no old registry
password or signing private key is needed. OIDC requires `id-token: write`.

Images support Linux AMD64 and ARM64 and are published to `ghcr.io/kobii-git/homelab-dashboard`.
Both published platform variants are scanned before signing the image index. Minimal SLSA provenance
retains source revision, build materials and platform while avoiding rich environment metadata. Build
record uploads are disabled because they can retain complete GitHub event payloads, including contact
information. SBOM generation, vulnerability scanning and digest signing remain enabled. See
[Docker provenance modes](https://docs.docker.com/build/metadata/attestations/slsa-provenance/).

Channels:

- `main` publishes `latest` and `main`.
- `beta` publishes `beta` after its workflow is updated and passes.
- Release tags publish semantic-version tags; builds also publish `sha-*` references.
- Production deployments should use the verified `sha256` digest, rather than a moving tag.

Source visibility and container-package visibility are separate owner decisions. Complete the release review in `docs/OPEN_SOURCE_READINESS.md` before declaring public readiness. Public source never
changes the supported private LAN/VPN application deployment. Verify package visibility separately;
new container packages default to private.
If an existing package is not connected to this repository, its owner must grant the repository
Actions access before the job can publish.

For a private GHCR package, deployment hosts need authenticated package-read access. Use a GitHub personal access token (classic)
with `read:packages`, limited to an account authorized for this private package. Enter it at Docker's
password prompt; do not put tokens in Compose, Git, shell command arguments, or documentation:

```sh
docker login ghcr.io --username YOUR_GITHUB_USERNAME
```

See [GitHub's container registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
for package access and credential requirements.

## Verify before deploying

The workflow signs the pushed digest using its GitHub OIDC identity and verifies the signature before
reporting success. Sigstore's public transparency log records signing metadata, including repository,
workflow identity, and image digest. It does not receive application databases or configuration.

Obtain the digest from a successful run and verify it with Cosign. Sign in to GHCR if the
package is private.

```sh
IMAGE='ghcr.io/kobii-git/homelab-dashboard@sha256:REPLACE_WITH_VERIFIED_DIGEST'
cosign verify \
  --certificate-identity 'https://github.com/Kobii-git/homelab-dashboard/.github/workflows/docker.yml@refs/heads/main' \
  --certificate-oidc-issuer 'https://token.actions.githubusercontent.com' \
  "$IMAGE"
```

For an intentionally selected beta or release build, use its exact `refs/heads/beta` or `refs/tags/v...`
identity. Do not broaden verification to arbitrary identities. See [Sigstore's CI guide](https://docs.sigstore.dev/quickstart/quickstart-ci/).

Set `HOMELAB_IMAGE` to that verified digest in the deployment environment. `REGISTRY_HOST` and
`IMAGE_TAG` are no longer Compose inputs. Back up the database and assets before changing the running
image, then follow [secure deployment](docs/SECURE_DEPLOYMENT.md) and
[backup and recovery](docs/BACKUP_AND_RESTORE.md). Repository migration does not deploy the application.
LAN/VPN-only HTTPS, sign-in, proxy restrictions, and public-status defaults are unchanged.

## Retained source administration

This migration covers active development. Legacy images and source administrative settings stay on
Gitea; see the [migration record](docs/GITHUB_MIGRATION.md).

Git history does not contain repository permissions, webhooks, runner settings, registry contents,
Actions logs, or secrets. Review those separately with a source administrator. Do not copy legacy
credentials into GitHub; replace only still-needed integrations with scoped credentials. Avoid
recreating webhooks that would publish twice or expose the private application.

Keep old image digests available for rollback until a new GitHub build has passed all gates and an
operator has validated the replacement deployment. Historical CI logs are archival evidence, not
GitHub Actions runs, and should not be replayed as releases.

## Prepare a GitHub release

1. Check the version in `package.json`, the root lockfile, README, changelog, and release notes.
   Confirm the tagged tree will contain the [install guide](docs/INSTALL.md), the
   [feature gallery](docs/FEATURES.md), and all of its images. Use a disposable instance and
   fictional data for each screenshot.
2. Resolve the owner decisions in the [public readiness review](docs/OPEN_SOURCE_READINESS.md),
   including historical privacy, asset rights, and package access. Verify support and the private
   security-reporting path. For a public package, test an anonymous pull with a clean Docker
   configuration. For a private package, document who can pull it and keep the source-build option
   available.
3. Run `HOMEPAGE_FIREFOX=1 npm run validate` with the matching Playwright browsers and verify the
   GitHub workflow on the reviewed release commit. After the version tag is authorized, point it at
   that exact commit and wait for the tagged workflow to pass. Verify both registry platforms and
   the signed digest using the tag's exact workflow identity.
4. The checked-in notes use relative links so GitHub can render them on the branch before the tag
   exists. Once the tag exists, run these commands from the repository root to create a release
   draft with links pinned to that tag.

   ```sh
   tag=v0.8.7
   repo_url=https://github.com/Kobii-git/homelab-dashboard
   raw_url=https://raw.githubusercontent.com/Kobii-git/homelab-dashboard
   notes=$(sed \
     -e "s|](\.\./screenshots/|](${raw_url}/${tag}/docs/screenshots/|g" \
     -e "s|](\.\./\.\./|](${repo_url}/blob/${tag}/|g" \
     -e "s|](\.\./|](${repo_url}/blob/${tag}/docs/|g" \
     "docs/releases/${tag}.md") &&
   printf '%s\n' "$notes" | gh release create "$tag" docs/screenshots/*.png \
     --verify-tag --draft --title "Homelab Dashboard $tag" --notes-file -
   ```

5. Open the draft and check the cover image, tagged documentation links, screenshot assets,
   and release title. Include the verified image digest and the successful tagged workflow run in the
   release description. Publish after the checks pass and verify the public Releases view and source
   archive. See [GitHub release management](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository).
