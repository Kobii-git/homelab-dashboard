import { useMemo, useState } from "react";
import { Folder, Globe } from "lucide-react";
import { collectionLabel } from "../../../shared/homepageView";
import type { HomeLayout, HomepageSnapshot, WorkspaceId } from "../../../shared/homepage";
import { workspaceShortcuts } from "./shortcuts";

export function ShortcutPicker({ snapshot, workspace, layout, onChange }: {
  snapshot: HomepageSnapshot;
  workspace: WorkspaceId;
  layout: HomeLayout;
  onChange: (layout: HomeLayout) => void;
}) {
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState({ center: 0, sidebar: 0 });
  const options = useMemo(() => {
    const labels = new Map<string | null, string>();
    function label(id: string | null) {
      if (!labels.has(id)) labels.set(id, collectionLabel(snapshot.data, id));
      return labels.get(id)!;
    }
    return [
      ...snapshot.data.collections.filter(c => c.workspaceId === workspace).sort((a, b) => a.sortOrder - b.sortOrder)
        .map(c => ({ id: c.id, kind: "collectionIds" as const, name: c.name, detail: label(c.id) })),
      ...snapshot.bookmarks.filter(b => b.workspaceId === workspace && !b.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder)
        .map(b => ({ id: b.id, kind: "bookmarkIds" as const, name: b.name, detail: label(b.collectionId) })),
    ].map(option => ({ ...option, search: `${option.name} ${option.detail}`.toLocaleLowerCase() }));
  }, [snapshot.data.collections, snapshot.bookmarks, workspace]);
  const needle = query.trim().toLocaleLowerCase();
  const matches = needle ? options.filter(option => option.search.includes(needle)) : options;
  return <section className="hp-shortcut-picker" aria-label="Choose bookmark placement">
    <h3>Bookmark folders and sidebar</h3>
    <p className="muted-copy">The top bar shows folders with dropdown lists of bookmarks. Choose individual sidebar links separately, including links inside folders. Your bookmarks stay in their original folders.</p>
    <label>Find a bookmark or folder<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPages({ center: 0, sidebar: 0 }); }} placeholder="Filter your saved places…" /></label>
    <div className="hp-placement-columns">
      {(["center", "sidebar"] as const).map(surface => {
        const key = surface === "center" ? "centerShortcuts" : "sidebarShortcuts";
        const selection = layout[key];
        const { links, folders } = workspaceShortcuts(snapshot, workspace, selection, surface);
        const effective = { bookmarkIds: links.map(b => b.id), collectionIds: folders.map(c => c.id) };
        const selected = new Set(surface === "sidebar" ? effective.bookmarkIds : effective.collectionIds);
        const filtered = matches.filter(option => option.kind === (surface === "sidebar" ? "bookmarkIds" : "collectionIds"));
        const last = Math.max(0, Math.ceil(filtered.length / 60) - 1);
        const page = Math.min(pages[surface], last);
        const visibleOptions = filtered.slice(page * 60, (page + 1) * 60);
        return <fieldset key={surface}>
          <legend>{surface === "center" ? "Top bookmark folders" : "Sidebar links"}</legend>
          <p className="muted-copy">{links.length + folders.length} selected · {selection === null ? (surface === "center" ? "Following top-level folders" : "Following unfiled links") : "Your selection"}</p>
          <div className="hp-actions">
            <button type="button" disabled={selection === null} onClick={() => onChange({ ...layout, [key]: null })}>{surface === "center" ? "Use top-level folders" : "Use unfiled links"}</button>
            <button type="button" onClick={() => onChange({ ...layout, [key]: { bookmarkIds: [], collectionIds: surface === "sidebar" ? selection?.collectionIds ?? [] : [] } })}>Clear selection</button>
          </div>
          {last > 0 && <div className="hp-actions">
            <button type="button" disabled={!page} onClick={() => setPages({ ...pages, [surface]: page - 1 })}>Previous</button>
            <span role="status">Page {page + 1} of {last + 1} · {filtered.length} choices</span>
            <button type="button" disabled={page === last} onClick={() => setPages({ ...pages, [surface]: page + 1 })}>Next</button>
          </div>}
          <div key={page} className="hp-placement-list" tabIndex={0} role="group" aria-label={`${surface === "center" ? "Homepage" : "Sidebar"} bookmark choices`}>
            {visibleOptions.map(option => <label className="hp-placement-option" key={`${option.kind}-${option.id}`}>
              <input type="checkbox" checked={selected.has(option.id)} onChange={event => {
                const stored = surface === "sidebar" ? selection ?? effective : effective;
                const ids = stored[option.kind];
                onChange({ ...layout, [key]: { ...stored, [option.kind]: event.target.checked ? [...ids, option.id] : ids.filter(id => id !== option.id) } });
              }} />
              {option.kind === "collectionIds" ? <Folder size={17} aria-hidden="true" /> : <Globe size={17} aria-hidden="true" />}
              <span>{option.name}<small>{option.detail}</small></span>
            </label>)}
            {!visibleOptions.length && <p className="muted-copy">{options.length ? "No matching bookmarks or folders." : "Add links or folders in Manage bookmarks to choose them here."}</p>}
          </div>
        </fieldset>;
      })}
    </div>
  </section>;
}
