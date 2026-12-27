# Your browser homepage

Home and Work share saved content through the private dashboard server. Operations retains the
monitoring view. Each tab keeps its own workspace. New tabs and reloads start in the last workspace selected in this browser.

## Search and ChatGPT

The central search box opens Google results in a new tab when you press Enter. Typing does not send partial queries to a search provider. Choose a second engine in **Settings → Integrations & system → Daily tools → Search engine** to add a separate button beside Google. The second engine receives a query only when you press its button. To search saved links, open **Bookmarks → Manage bookmarks** and use **Find a saved site…**.

The **ChatGPT** shortcut in Favorites opens your normal ChatGPT account in another tab. Pin conversation URLs as bookmarks.
Work's prompt library stores reusable text with edit, delete, and copy controls. **Copy selected items**
previews selected bookmark titles, URLs, and notes before copying; paste them yourself in ChatGPT.
There is no subscription embedding, ChatGPT history sync, or AI API usage in these homepage features.
The separately configured legacy AI operations briefing is not enabled by homepage setup.

## Bookmarks

Open **Bookmarks → Manage bookmarks → Add bookmark** for an HTTP/HTTPS link without embedded credentials. Choose Home or Work, a
collection, favorite status, notes, and a reading state. The pencil opens a dedicated bookmark editor.
Bookmarks have explicit classification and cannot be monitored. Existing disabled websites are
classified once during upgrade; existing service IDs, groups, and monitoring history are retained.

The row below search on Home and Work shows compact folder buttons. Use **More folders** when they do not all fit. Each folder opens a dropdown list of bookmarks. Nested folders open submenus. By default it follows the workspace’s top-level folders; select specific folders under **Settings → Appearance & widgets → Customize home/work → Top bookmark folders**. The optional **Favorites** dropdown sits beside these folders and retains bookmark favorites, Home service favorites, service inspection actions, and ChatGPT. Older saved link-only selections display top-level folders without rewriting saved bookmarks. An explicitly empty selection stays empty.

The slim vertical bookmarks bar independently shows individual links for the selected workspace.
Choose **Sidebar links** in customization to pin any bookmark, including links inside nested folders,
without moving it or changing the top folder selection. The default follows unfiled links; an explicitly
empty selection stays empty. Older saved sidebar folder selections are retained but no longer displayed.
The first 24 selected links appear directly; **More sidebar links** contains only the remaining selected
links. **Bookmarks** always opens the complete library, including its folders.
Dashboard, Services, and Notes sit above the shortcuts, with Settings below. Collapse the bar to icons or hide it;
the reveal button brings it back. On phones, primary navigation sits above a separate row for search, bookmarks, theme, and logout.

The bar opens a compact bookmark menu without a backdrop. Hover or click a folder inside a menu to open its
submenu to the side. Use Up/Down to move, Right or Enter to open a folder, and Left or Escape to go
back. Escape at the root closes the menu and returns focus to its button; clicking elsewhere dismisses
it and lets you use that control immediately. On narrow screens, folders replace the menu's contents
and a **Back** row returns to the parent folder. Search saved links in **Manage bookmarks**.
The menu is available from every signed-in page. **Switch to Home/Work bookmarks** follows
the same selected workspace as the homepage and Settings. Adding and editing stay in the manager.

Open **Settings → Bookmarks & folders → Manage collections** to create, rename, or reparent folders. Move links and child
collections out before deleting a folder. Select links for bulk workspace/folder moves, trash, or copy.
Trash supports restore; permanent deletion requires confirmation and recent password verification.
Use the arrow controls to reorder bookmarks with the keyboard, or drag a bookmark onto another. Moving a filtered link keeps the other links in their previous positions. The shortcut picker shows up to 60 choices per column and keeps selections when you filter or change pages.
The Settings manager shows 60 links per page. Everyday folders initially show 60 links, with
**Show more bookmarks** for the rest. The library supports up to 10,000 bookmarks.

In **Settings → Bookmarks & folders → Import & export**, import a browser's bookmark **HTML export**, up to 5 MiB / 10,000 links. Review additions, folder paths,
and duplicate counts before applying. Exact normalized URL duplicates in the destination workspace
are skipped, including links already in trash. Query strings and fragments remain significant.
To make that file in Firefox, open **Bookmarks → Manage bookmarks → Import and
Backup → Export Bookmarks to HTML** and save `bookmarks.html`. Use the HTML export,
not Firefox's JSON/JSONLZ4 bookmark backup. In Internet Explorer, open
**Favorites → arrow beside Add to Favorites → Import and Export → Export to a file → Favorites**,
select the top Favorites folder, and save `bookmark.htm`. If Internet Explorer
is no longer available, export the favorites from the browser where they now
reside as bookmark HTML. Choose **Home** or **Work** in the app, then select the
saved `.html` or `.htm` file under **Import browser HTML**. Import each browser
file separately and review its preview before applying. These files contain
bookmarks and folders only; browser passwords, history, cookies, and settings
do not enter the app.
HTML is parsed on the server without executing scripts or loading addresses. Unsafe URLs invalidate
the preview. Preview tokens expire after ten minutes. Undo is available for ten minutes and only if
no configuration changes happened after import; it removes imported links and leaves empty folders.
Export one workspace as browser-compatible HTML or a JSON inventory. JSON inventory import is not
supported; use HTML for browser migration or the configuration archive for a complete restore.

## Customize and plan

**Settings → Appearance & widgets → Customize home/work** controls widget visibility, order, width,
accent, clock, and backgrounds. Choose **Tidal**, **Aurora**, **Blue hour**, or **Graphite** from the thumbnail picker, or keep Plain, Dawn, Ocean, or an uploaded PNG. The large preview follows the current light/dark theme. Home and Work save their choices separately. These built-ins are bundled static images with no animation or remote image service; artwork provenance is documented in [Background assets](BACKGROUND_ASSETS.md).
Homepage modules use flat sections with subtle dividers in a responsive one-, two-, or three-column grid. Content and workspace backgrounds extend across the available screen width, including wide monitors. Wide modules span the full row. Home places enabled **Services** first in the widget grid, always open and across the full width. Service entries sit side by side and wrap within each group, becoming a single column when space is limited. Its old order, width, and presentation values remain stored for compatibility; customization keeps its visibility toggle. Work retains its saved Services placement and display controls. Other grid widget order, widths, visibility, and presentation are preserved.
Choose **Always open** or **Dropdown** for each section:
dedicated content stays visible, while a dropdown opens when you click its title (or press Enter/Space).
You can mix both styles. Collapsing a section preserves its unsaved draft while you stay in that workspace.
Display choices sync with the saved layout; dropdowns start closed when the workspace opens.
**Balanced arrangement** previews a compact ordering with normal-width sections, except wide Notes and
Media. It preserves enabled widgets, dropdown choices, shortcut selections, accents, and backgrounds.
Choose **Save layout** to apply it, or **Cancel preview** to keep the saved layout.
**Weather beside clock**, **Favorites dropdown**, and **Bookmarks in sidebar** control these fixed
areas independently for each workspace. Their old saved width, position, and presentation values remain
compatible but do not affect their new locations or appear in the arrangement controls.
Save applies the layout to your other devices; Cancel restores the saved layout; Reset changes only
the preview until saved. PNG uploads support non-interlaced RGB/RGBA images under 4 MiB and four
megapixels. Uploaded images live in SQLite and are included in configuration archives. Delete unused
images in customization. Background storage is limited to 24 MiB / 32 images.

Enable **Weather beside clock** in customization. A small icon, temperature, and condition appear to
the left of the clock on Home and Work, including when the clock is hidden. Open weather for its
location, feels-like temperature, three-day forecast, attribution, and **Location & units** settings.
Cached readings remain available with a discreet indicator; detailed failures appear in the status
strip. Escape returns focus to the weather button; clicking outside dismisses the disclosure.
Choose location and units in **Settings → Integrations & system → Daily tools**. Other optional calendar/task/mail/media/storage widgets still
require their existing read-only connector settings. Provider failures do not block saved links.

Open **Notes** in the rail from any page for quick capture and a scrolling saved-note list. Choose Home
or Work to switch note libraries. Search matches titles and full note text. **Save notes** (or
⌘/Ctrl + Enter in the scratchpad) adds a note to the top of the list and clears the scratchpad.
Click a note to read or edit its full text, or use **New note** to give it a title. Deleting a note requires confirmation.
The same notes can appear as a homepage widget. Work also includes a reading list, prompt templates,
and a 25-minute timer.
Original scratchpad text remains available as a note called **Scratchpad**. Saving that original note
moves it into the saved list. Saved notes sync across devices. Unsaved notes stay in this tab when
you change pages or switch between Home and Work. Typing while a save is in progress keeps your
new edits in the editor. Save again to update the same note. Sign-out, session expiry, closing the
tab and reloading clear these private drafts. The focus timer survives reloads when browser storage is available.

The **Services** sidebar item opens a service launcher with search by name or description. Click a
service's icon, name, or description to open it. **Manage services** opens configuration
under Settings. Operational filters, checks, and service reordering remain in **Operations**;
the homepage Services module stays focused on launching and inspecting services.

Integration settings are grouped into **Daily tools**, **Connections**, **Security events**, and **Account & runtime**.
Changing groups preserves unsaved form edits while the Settings page stays open. If navigation would
discard a settings draft, cancel the confirmation to stay and save. **Add a host monitor** in the
command palette opens **Connections** and focuses the host name.

For Todoist, enable its read-only source in **Settings → Integrations & system → Daily tools → Personal context**,
then enable the **Todoist** widget for Home or Work under Appearance & widgets. The source requires
the existing server environment token; credentials are never stored in notes or browser settings.

Visible pages check configuration revision every 30 seconds and on focus or reconnection. Unchanged saved state stays in the shared memory cache. When the revision changes, one read updates every view. Live service signals refresh independently. Rapid tab switches share refreshes. If a service detail
refresh fails, the last loaded history stays visible and **Retry checks** reloads it. Hidden pages pause
polling. Concurrent edits produce a conflict, preserve the draft, and offer reload plus deliberate
resubmission against the latest version. The app is not an offline editor or native browser sync tool.

## Work timesheet notes

The Work dashboard places enabled **Notes** on the left and **Timesheet notes** on the right beneath
Google search, stacking them on smaller screens. The enabled focus timer sits below the other Work
widgets. These fixed positions ignore saved order and width values without changing stored layouts;
Notes and the timer retain their visibility and dropdown settings.

Timesheet notes use small **MON–FRI** tabs with one short editor always visible. Today is selected
initially (Monday on weekends). Click a tab to switch days; clicking the selected tab keeps it open.
Arrow keys, Home, and End navigate the tabs. Escape returns focus from the editor to its tab.
Abbreviations retain full accessible weekday names. Indicators show today, populated days, and
conflicts. Switching days preserves drafts and keeps autosaving; errors and conflict indicators stay visible.
The current week follows your browser’s local date. Notes save automatically
after a short typing pause; **Save now** or **⌘/Ctrl + Enter** saves immediately. Wait for
**All changes saved** before closing the app. Previous/next arrows revisit saved weeks; **This week**
returns to the current one. A new week starts empty without removing earlier entries. Clearing all five
daily entries removes only that week’s saved entry. This section is always present in Work and does not change
your stored widget layout or regular notes.

**Copy week** opens a dated text preview to paste into your timesheet. If clipboard access is unavailable
on a private HTTP origin, select the preview text and copy manually. Nothing is submitted to an external
timesheet service, and the feature does not track hours or run a timer.

Failed saves keep the draft in memory across in-app navigation. Sign-out or session expiry clears
private memory, including pending timesheet drafts. The browser warns
before closing or reloading while a draft is pending; drafts are not an offline backup. Week navigation
waits until edits are saved or deliberately discarded. When devices edit different days, the latest
untouched days are retained. Conflicting edits to the same day show the saved text for review before
**Keep my edits** or **Discard edits**. A stale configuration revision requires **Retry save** after refresh.
Saved weeks sync across devices and are included in configuration backups. Up to 520 weeks and 500,000
characters total are supported, with 5,000 characters per day; reaching a limit reports an error and never
silently deletes old entries.

## Browser setup

Use the deployed `https://home.example.com` address after completing [private HTTPS](PRIVATE_HTTPS.md).
A **homepage** controls the Home button, **startup** controls new browser launches, and **new tab** is a
separate browser feature. Configure each one you want. Session expiry still requires sign-in.

| Browser | Homepage / startup | New tabs |
|---|---|---|
| Chrome | Settings → Appearance → Home button; On startup → Open specific pages | An approved existing redirect extension is needed for a custom URL. |
| Edge | Settings → Start, home, and new tabs; set startup and Home-button URL | Use an approved compatible redirect extension; browser policy can override it. |
| Brave | Settings → Appearance and On startup | Use an approved Chromium-compatible redirect extension. |
| Firefox | Settings → Home → Homepage and new windows → Custom URLs | New Tab Override is an existing option; inspect its permissions before installing. |
| Safari on macOS | Settings → General → Homepage; set new windows to Homepage | Set “New tabs open with” to Homepage; no redirect extension is required. |

Extension review (2026-09-24): [Firefox New Tab Override](https://addons.mozilla.org/en-US/firefox/addon/new-tab-override/)
listed version 19.0.0, updated July 19, 2026. Its declared permissions include settings, history,
recently closed tabs, tabs, cookie/container handling, and storage. These permissions are broader than
a simple link, so review them before choosing it. The Chromium [New Tab Redirect listing](https://chromewebstore.google.com/detail/new-tab-redirect/icpgjfneehieebagbmdbhnlpiopdcmna)
listed version 3.1.6, last updated October 24, 2023; its age means it is a candidate requiring fresh
compatibility/permission review, not a blanket recommendation. No extension is installed by this app.

Mobile browsers have different startup/new-tab restrictions and may not support these extensions.
Use a bookmark or Add to Home Screen where available. Installing Home does not change your browser's
new-tab settings. When away from home, connect your [VPN](OPNSENSE_WIREGUARD.md) to load private
content. A first visit needs a working route and DNS.

See [configuration backups](BACKUP_AND_RESTORE.md) and the [optional feature backlog](HOMEPAGE_BACKLOG.md).

## Status and destination icons

The strip beneath the dashboard header summarizes service health and the integrations enabled in the
current workspace. **View details** expands provider errors and links to service details or Settings.
Cached values remain visible in their sections. Unknown or unconfigured signals remain neutral rather
than appearing healthy. Operations puts its attention briefing before metrics and the service directory.
The optional public status page uses the same surfaces and follows the device's light/dark preference.

Favorites, shortcuts, and services share consistent icon frames. Service logos use the existing
same-origin proxy; ChatGPT and YouTube bookmark logos are bundled locally. Other bookmarks and failed
images use two-letter initials. No arbitrary bookmark favicon lookup is performed. Logo sources and
notices are linked from **Settings → Integrations & system → Account & runtime → Credits**.

## Verify an update

The top app bar keeps the loaded UI version visible on every signed-in page, alongside the commit ID when supplied by the build. The version is read from `package.json`. On sign-in, focus, and reconnection, an authenticated build check detects a different version or a different valid commit ID. **Reload for v…** or **Reload for updated build** offers a manual reload. Unsaved editors are named in a confirmation that defaults to staying; browser reload/close also prompts while edits are pending. Runtime Health retains the full authenticated build diagnostics.

## Loading and browser caching

On Home and Work, you can type and submit a Google search while the dashboard script loads and
the app checks your session. The field keeps your text, focus and selection when your workspace
opens. Opening results requires internet access.
The full dashboard waits for sign-in. Home and Services request current signals separately from bookmarks.
While the layout is loading or unavailable, choose **Open services** to use the launcher. Saved
widget visibility takes effect once the layout loads. Operations loads history and favorite bookmarks
when opened. Slow service icons show initials and load two at a time.

After a successful sign-in on a supported HTTPS browser, a service worker saves the public startup
page and its entry JavaScript and CSS. Use the plain root URL for new tabs. You can install the app
from the browser menu where available. The public search interface can reopen without a connection
to the dashboard. If you started offline, Home retries when the browser reports a connection and
keeps the search text you typed. If your LAN or VPN is still connecting, choose **Retry** once it is ready.
Browsers that block storage or service workers use normal online loading. When the browser blocks
storage, display preferences apply only to the current tab.

The worker never caches API replies, login details, uploaded images or the status page. Signing out
leaves the public interface available. Updates replace it without interrupting an open editor.
If a browser is stuck on an old build, save drafts and open `/?fresh=1` on the same origin to fetch
the current application directly. After rolling back to a build without a worker, unregister
`/home-worker.js` in browser developer tools and remove the `homelab-home-` caches for this site.

Versioned built-in wallpapers and hashed JS/CSS use a one-year immutable browser cache. Built-in logos use a one-day cache with ETag revalidation. Private API responses, uploaded backgrounds, and posters retain their existing cache policies.

Over HTTPS, open **Settings → Appearance & widgets** and enable **Keep favorite bookmarks on this device**. The browser saves an encrypted copy of up to 24 favorite bookmarks per workspace and can open them while the full homepage loads. The dashboard verifies your session and checks the saved homepage revision before using the copy. Favorite links require connectivity to their own destinations, and the dashboard still needs access over the LAN or VPN. This setting alone leaves the rest of the dashboard in memory.

The setting applies to this browser profile. Turning it off, signing out, or detecting an expired session removes the copy. Enable it only on a device you trust.

### Save the dashboard on a trusted device

Open the production dashboard over HTTPS and sign in. In **Settings → Appearance & widgets**,
find **Dashboard on this device**. Both the dashboard copy and offline access are off by default.
The smaller favorites option above works independently.

1. For faster online startup, select **Save dashboard on this device**. To also use it during an
   outage, first select **Allow read-only offline access** and enter a separate passphrase of
   12–256 characters twice. Choose whether to include saved notes and timesheets offline.
2. Wait for **Dashboard saved on this device**. This confirms Home, settings and services have
   been saved. If the copy is incomplete, reconnect and choose **Retry saving device copy**.
   For read-only offline use, also wait for **Offline startup ready**. This checks that the active
   service worker still has the startup files. If unavailable, allow service workers and site
   storage, reload while connected and check again. Use the plain root address for new tabs.
3. To change the passphrase or offline options, select **Remove dashboard from this device**
   and save a new copy. This leaves the server's data intact. A forgotten passphrase cannot be
   recovered. You can also remove the copy from the offline unlock screen.

On return, the browser checks the session and setup with the server. A matching revision lets it
reuse Home, Work and settings without downloading them again. A change to the shared revision
can require a new homepage and settings snapshot. Service shortcuts have a separate version.
The server sends fresh readings without repeating unchanged shortcut details. The browser can
reuse successful weather and release summaries for 15 minutes. Calendar, task, mail and media
data stay in memory. Operations still loads its detailed data on demand.

The encrypted online copy includes both workspaces, including bookmarks in trash, bookmark details,
prompts, layouts, saved notes, timesheets, service directory, settings and selected uploaded
backgrounds. Each encrypted section has a 16 MiB limit measured before encryption. If storage
is blocked, corrupt or full, use the normal online dashboard. A temporary read failure leaves
the encrypted copy in place. The browser can fetch missing sections again while online.
A device copy is never a backup.

### During an outage

If the dashboard cannot reach the server on startup, enter your offline passphrase and select
**Unlock offline copy**. Search Home or Work bookmarks and service links, and check the time
of the last saved readings. A destination still has to be reachable. The optional workspace text
contains saved entries only. Editing, administration, live checks and queued changes are unavailable.
Select **Lock** before walking away. The dashboard retries on connection or focus and every 20
seconds while visible with a saved copy and network connectivity. You can also choose **Reconnect**.

Offline access ends at the saved session's expiry according to the device clock. A disconnected
browser cannot detect a remote sign-out or password change immediately. Once it learns that the
session is invalid, it removes the copy. Sign out on the device or clear site data before handing
it to anyone else. If rolling back to a version without device storage, remove the copy first or
clear site data afterwards.
