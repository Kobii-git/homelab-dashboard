# Home over OPNsense WireGuard

Use one private HTTPS address on the LAN and on your phone or laptop away from home.
WireGuard terminates on OPNsense. The dashboard keeps its own single-admin login.
No dashboard port, administrative interface or public status page needs to be exposed on WAN.

## Choose addresses

These are example values for an IPv4 split tunnel. Replace them consistently, choose a tunnel
subnet that does not overlap your LAN or other VPNs, and reserve the proxy's LAN address.
Reuse an existing VPN or trusted private HTTPS proxy if you already have one.

| Setting | Example |
|---|---|
| Browser homepage and exact app origin | `https://start.home.arpa` |
| Private HTTPS proxy on the Docker host | `192.168.50.10` |
| OPNsense WireGuard endpoint, resolvable off-site | `vpn.example.com:51820` |
| OPNsense tunnel address and DNS server | `10.77.0.1/24` |
| First device | `10.77.0.2/32` |

Only the VPN endpoint needs public reachability. For a changing WAN address use dynamic DNS.
An upstream router under your control can forward the WireGuard UDP port to OPNsense.
If your ISP uses carrier-grade NAT, confirm inbound reachability with the ISP before relying
on this design. Keep the dashboard hostname in private DNS.

## Prepare HTTPS at home

1. Back up OPNsense configuration and [the dashboard database](BACKUP_AND_RESTORE.md).
   Keep local access to the firewall during changes. Retain the existing Compose project,
   data volume, credentials and integrations.
2. In **Services → Unbound DNS → Overrides**, add host `start`, domain `home.arpa`,
   address `192.168.50.10`. Give LAN clients this resolver. If you already have a private
   hostname with a valid certificate, keep it and substitute that hostname everywhere.
3. For a dedicated native Caddy service on the Docker host, copy
   [Caddyfile.lan](../deploy/private-https/Caddyfile.lan) to its protected configuration
   directory. Set `LAN_BIND_IP` in the **Caddy service environment** to the host's
   private address. It defaults to loopback. Validate the file with
   `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`. Arrange for
   Caddy to listen on private TCP 443 and preserve its data directory. Use a host firewall
   to allow only the intended LAN and VPN clients. This file is for a dedicated instance.
   Avoid replacing an existing multi-site proxy configuration.
4. The supplied file uses [Caddy's internal CA](https://caddyserver.com/docs/caddyfile/directives/tls).
   After starting Caddy, distribute **only** the public root certificate from
   `pki/authorities/local/root.crt` under its data directory. Verify its fingerprint through
   a trusted channel before trusting it on each authorized device and browser. Protect the
   CA private key and encrypted backup. A trusted CA can issue certificates for other names.
   If you prefer public certificate trust, use an owned domain and the alternative
   [private DNS-01 deployment](PRIVATE_HTTPS.md). That standalone Compose project has its
   own volumes.
5. Keep the app on `127.0.0.1:4173`. In the existing root Compose environment set
   `DASHBOARD_BIND_IP=127.0.0.1`, `DIRECT_HTTP_LAN=false`, `PUBLIC_STATUS_MODE=disabled`,
   `APP_ORIGIN=https://start.home.arpa` and `TRUST_PROXY_CIDRS` to the **single proxy
   source address observed by the container** with a host prefix. Docker may translate
   the host's loopback connection. Do not trust the VPN or LAN subnet. See
   [Secure Deployment](SECURE_DEPLOYMENT.md) for the proxy contract. Validate with
   `docker compose config --quiet`. Apply the configuration to the existing project
   during the approved deployment. Confirm login over HTTPS on the LAN before proceeding.

## Set up WireGuard on OPNsense

Follow the [OPNsense road warrior guide](https://docs.opnsense.org/manual/how-tos/wireguard-client.html)
for your installed version. If you have a working instance, add only the missing peer,
routes, DNS and access rules.

1. In **VPN → WireGuard → Instances**, create an enabled instance. Generate its keys
   locally, choose UDP `51820` and tunnel address `10.77.0.1/24`. Leave the advanced
   instance DNS server field empty. Retain the instance public key for the client.
2. In the WireGuard app create an empty tunnel on the device. Keep its private key on
   the device. In **VPN → WireGuard → Peers**, add its public key, assign
   `10.77.0.2/32` as the peer's Allowed IPs and attach it to the instance.
   Use a separate key pair and unique tunnel address for each device.
3. Enable WireGuard and apply. Under **Interfaces → Assignments**, assign the instance's
   `wg` device, enable it, and leave interface IP configuration unset. Check that
   [Unbound](https://docs.opnsense.org/manual/unbound.html) listens on the tunnel
   address and allows the intended VPN clients. Reload Unbound after assignment.
4. In **Firewall → Rules**, allow the following inbound traffic. Use an alias containing
   the approved client tunnel addresses for additional devices. Review wider group rules
   that could already grant access. Keep other tunnel traffic denied.

| Interface | Source | Destination | Protocol and destination port |
|---|---|---|---|
| WAN | Remote clients | WAN address | UDP 51820 |
| Assigned WireGuard | `10.77.0.2/32` | `10.77.0.1` | UDP and TCP 53 |
| Assigned WireGuard | `10.77.0.2/32` | `192.168.50.10` | TCP 443 |

5. On the device, use the [client template](../deploy/private-https/wireguard-client.conf.example)
   as a field reference. Use the instance public key and your real WAN endpoint.
   **Client AllowedIPs** covers the DNS and proxy destinations. **OPNsense peer Allowed IPs**
   covers only that client. Ordinary internet traffic stays on the device's connection.
   The client DNS setting may send all DNS queries through home while connected.
   If the client needs to maintain an idle NAT mapping, see
   [WireGuard keepalive guidance](https://www.wireguard.com/quickstart/).
6. Ensure the Docker host can route replies to the tunnel subnet via OPNsense. No
   internet exit routing is needed. Links to other private services open directly
   in the browser. Add a specific client route and corresponding firewall permission
   for each intended destination, including any required DNS records.

## Verify and recover

- Turn off Wi-Fi, connect the VPN on mobile data and verify a recent handshake.
  Confirm the private hostname resolves to the intended LAN address. Test certificate
  trust, dashboard login, a harmless settings save, a new tab and sign-out.
- With the VPN disconnected and Wi-Fi still off, open a fresh private browser window.
  The dashboard API must be unreachable. A previously used browser can still display
  the local search interface. No private content should appear on a fresh offline load.
- On a trusted device enable **Settings → Appearance & widgets → Faster startup**
  for encrypted favorites. If using a new origin, sign in and set preferences again.
- To revoke a device, disable its peer, remove its access rule or alias entry and
  sign out of the dashboard to invalidate sessions. To undo a rollout, restore the
  previous proxy, app environment and DNS together. Remove only new VPN rules and
  peers. Retain the existing data volume. Remove trust for a retired CA once no
  other service relies on it.
