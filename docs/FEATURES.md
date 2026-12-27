# Feature tour

These screenshots were captured in Homelab Dashboard v0.8.7. The instance uses fictional bookmarks,
notes, service destinations, and recorded monitoring samples.

## Daily use

### Home launchpad

Open services from grouped cards, search Google, and keep your bookmark folders and favorites close
at hand. Home remembers its own layout, background, and shortcut choices.

![Home with Google search, bookmark folders, and grouped service cards](screenshots/home.png)

### Work workspace

Keep work shortcuts separate from Home. Capture daily notes in the Monday–Friday timesheet, browse
earlier weeks, copy a complete week, and use the focus timer.

![Work with bookmark folders, saved notes, weekday timesheet tabs, and a focus timer](screenshots/work.png)

### Bookmark manager

Open **Settings → Bookmarks & folders** to search, create nested folders, import browser HTML with a
preview, move links in bulk, restore links from Trash, or export to HTML and JSON.

![Bookmark manager with collection filtering, import and export controls, and saved links](screenshots/bookmarks.png)

### Notes

Open **Notes** to create and search saved text. Switch between Home and Work to keep each
workspace’s notes together.

![Notes workspace with a search field, text editor, and saved notes](screenshots/notes.png)

### Command palette

Use the search icon in the sidebar, `⌘K` on macOS, or `Ctrl+K` on other platforms to find saved links,
services, and dashboard actions. Pressing `/` also opens the palette when you are outside a text field.

![Command palette searching for and finding Grafana](screenshots/command-palette.png)

See the [browser homepage guide](BROWSER_HOME.md) for browser setup, customization, and trusted-device
offline access.

## Monitoring

### Operations

**Operations** brings together service health, the Daily Briefing, and configured host metrics and
read-only integrations. The briefing puts offline services and other issues near the top of the
view.

![Operations with the Daily Briefing, an offline service, and two host metrics cards](screenshots/operations.png)

### Service details

Open a service’s details to see its recent heartbeat, uptime, latency trend, and per-check results.

![Grafana service detail drawer with uptime, latency, heartbeat, and check information](screenshots/service-details.png)

### Services and checks

Manage the service catalog, start with a template, organize services into groups, and configure
primary availability and diagnostic checks. See [monitoring and integrations](INTEGRATIONS.md) for
supported check types and provider setup.

![Service catalog showing service templates and the configured service list](screenshots/services.png)

### Optional status page

The dashboard serves `/status` when the operator sets `PUBLIC_STATUS_MODE` to `aggregate` or
`services`. Aggregate mode displays counts. Services mode displays service names and recent
heartbeat history. The example uses services mode and fictional services.

![Read-only status page with service counts, names, and heartbeat history](screenshots/status-page.png)

## Settings and backups

### Appearance and widgets

Choose a different background, accent, shortcuts, and widgets for each workspace. Configure
optional tools, integrations, and Runtime Health from **Integrations & system**.

![Appearance settings with workspace tabs, color accents, and background previews](screenshots/settings.png)

### Configuration export and restore

**Data & backups** creates a portable configuration ZIP and previews a restore before replacement.
Follow the [backup runbook](BACKUP_AND_RESTORE.md) for full database recovery.

![Data and backups settings with configuration export and restore controls](screenshots/data-backups.png)
