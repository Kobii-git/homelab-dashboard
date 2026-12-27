import { useUnsavedChanges } from "../../lib/unsavedChanges";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Plus, Search, StickyNote } from "lucide-react";
import type { HomepageData, WorkspaceId } from "../../../shared/homepage";
import { ModalSurface } from "../../components/ModalSurface";
import { newHomepageId, type HomepageController } from "./useHomepage";

type Draft = { id: string; title: string; text: string; data: HomepageData; revision: number };

type Editor = { draft: Draft | null; notice: string; failed?: boolean };
const empty: Editor = { draft: null, notice: "" };

function changed(value: Draft | null, workspace: WorkspaceId) {
  if (!value) return false;
  const state = value.data.workspaces[workspace];
  const saved = state.savedNotes.find(note => note.id === value.id);
  const legacy = !saved && value.id === "legacy-scratchpad";
  return value.text !== (saved?.text ?? (legacy ? state.notes : "")) ||
    value.title !== (saved?.title ?? (legacy ? "Scratchpad" : ""));
}

function useWorkspaceNotes(workspace: WorkspaceId) {
  const [quick, setQuick] = useState(empty);
  const [editor, setEditor] = useState(empty);
  useUnsavedChanges(workspace === "home" ? "Home notes" : "Work notes",
    changed(quick.draft, workspace) || changed(editor.draft, workspace));
  return { quick, setQuick, editor, setEditor };
}

const NoteContext = createContext<Record<WorkspaceId, ReturnType<typeof useWorkspaceNotes>> | null>(null);

// Mounted only for an authenticated session. Leaving a view never persists private text to disk.
export function NoteDraftProvider({ children }: { children: ReactNode }) {
  const home = useWorkspaceNotes("home");
  const work = useWorkspaceNotes("work");
  return <NoteContext.Provider value={{ home, work }}>{children}</NoteContext.Provider>;
}

function notePreview(note: { title: string; text: string }) {
  const [first, ...rest] = note.text.trim().split("\n");
  return first === note.title && rest.join("\n").trim() ? rest.join("\n").trim() : note.text;
}

export function Notes({ home, workspace }: { home: HomepageController; workspace: WorkspaceId }) {
  const { quick, setQuick, editor, setEditor } = useContext(NoteContext)![workspace];
  const scratch = quick.draft;
  const editing = editor.draft;
  function setEditing(value: Draft) {
    setEditor({ draft: value, notice: changed(value, workspace) ? "Unsaved draft" : "" });
  }
  function closeEditor() {
    if (!home.busy && (!changed(editing, workspace) || window.confirm("Discard unsaved edits to this note? Cancel to stay and save."))) setEditor(empty);
  }
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const scratchRef = useRef<HTMLTextAreaElement>(null);
  const newNoteButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!editing && editor.notice === "Note deleted") newNoteButton.current?.focus();
  }, [editing, editor.notice]);
  const snapshot = home.snapshot!;
  const state = snapshot.data.workspaces[workspace];
  const notes = [
    ...(state.notes ? [{ id: "legacy-scratchpad", title: "Scratchpad", text: state.notes }] : []),
    ...state.savedNotes,
  ];
  const filteredNotes = notes.filter(note => `${note.title} ${note.text}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function draft(note = { id: newHomepageId(), title: "", text: "" }): Draft {
    return { ...note, data: structuredClone(snapshot.data), revision: snapshot.revision };
  }
  async function save(value: Draft, remove = false) {
    const update = editing ? setEditor : setQuick;
    update({ draft: value, notice: "Saving…" });
    try {
      const current = value.data.workspaces[workspace];
      const savedNotes = current.savedNotes.filter(n => n.id !== value.id);
      if (!remove) savedNotes.unshift({ id: value.id, title: value.title.trim() || value.text.trim().split("\n")[0].slice(0, 160), text: value.text });
      const saved = await home.saveData({ ...value.data, workspaces: { ...value.data.workspaces, [workspace]: {
        ...current, savedNotes, notes: value.id === "legacy-scratchpad" ? "" : current.notes,
      } } }, value.revision);
      update(latest => {
        if (latest.draft?.id !== value.id) return latest;
        if (latest.draft !== value) return {
          draft: { ...latest.draft, data: saved.data, revision: saved.revision },
          notice: "New changes unsaved",
        };
        return { draft: null, notice: remove ? "Note deleted" : editing ? "Note saved" : "Saved to your notes" };
      });
      // The saved editor changed only its own entry. Keep the quick note's
      // text and feedback, and advance its base only if both started together.
      if (editing) setQuick(latest => latest.draft?.revision === value.revision && latest.draft.id !== value.id
        ? { ...latest, draft: { ...latest.draft, data: saved.data, revision: saved.revision } }
        : latest);
      setQuery("");
      listRef.current?.scrollTo({ top: 0 });
    } catch (e) {
      update(latest => ({ ...latest, failed: true, notice: e instanceof Error ? e.message : "Could not save note" }));
    }
  }
  function recover(value: Draft): Draft {
    return { ...value, data: structuredClone(snapshot.data), revision: snapshot.revision };
  }
  function feedback(state: Editor) {
    return <p role={state.failed ? "alert" : "status"}>{state.notice}{state.failed && !home.error &&
      <button type="button" onClick={() => void home.refresh()}>Reload saved data</button>}</p>;
  }
  return <section className="hp-card hp-notes" aria-label="Notes">
    <div className="hp-card-title"><h3><StickyNote size={18} /> Notes <small>{notes.length}</small></h3>
      <button ref={newNoteButton} onClick={() => { setEditing(draft()); }}><Plus size={15} /> New note</button>
    </div>
    <div className="hp-notes-layout">
    <div className="hp-note-compose">
    <label className="hp-scratch-label" htmlFor={`scratch-${workspace}`}>Quick note</label>
    <p className="muted-copy">A scratchpad for whatever is on your mind.</p>
    <textarea ref={scratchRef} id={`scratch-${workspace}`} aria-label="Workspace notes" rows={4} maxLength={50_000} placeholder="Capture a thought…" value={scratch?.text ?? ""}
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && scratch?.text.trim() && !home.busy) { e.preventDefault(); void save(scratch); } }}
      onChange={e => { setQuick({ draft: { ...(scratch ?? draft()), text: e.target.value }, notice: "Unsaved draft" }); }} />
    <div className="hp-actions">
      <button disabled={!scratch?.text.trim() || home.busy} onClick={() => scratch && void save(scratch)}>Save notes</button>
      {scratch && <button disabled={home.busy} onClick={() => { setQuick(empty); }}>Discard draft</button>}
      {scratch && scratch.revision !== snapshot.revision && <button disabled={home.busy} onClick={() => setQuick({ draft: recover(scratch), notice: "Unsaved draft" })}>Keep draft against latest version</button>}
    </div>
    <p className="hp-note-hint">Save to add it to your list · ⌘ / Ctrl + Enter</p>
    {!editing && feedback(quick)}
    </div>
    <div className="hp-note-library">
      {!editing && editor.notice && feedback(editor)}
      <label className="hp-note-search"><Search size={16} aria-hidden="true" /><input aria-label="Find a note" placeholder="Find a note…" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="hp-note-list" ref={listRef} role="region" aria-label="Saved notes" tabIndex={0}>
        {filteredNotes.map(note => <button key={note.id} className="hp-note" onClick={() => { setEditing(draft(note)); }}>
          <strong>{note.title}</strong><span>{notePreview(note)}</span><ArrowUpRight size={15} aria-hidden="true" />
        </button>)}
        {!notes.length && <div className="hp-notes-empty"><StickyNote size={26} aria-hidden="true" /><strong>Your ideas belong here</strong><p>Save a quick note. It will appear here, ready to open whenever you need it.</p><button onClick={() => scratchRef.current?.focus()}>Write your first note</button></div>}
        {notes.length > 0 && !filteredNotes.length && <div className="hp-notes-empty"><p>No notes match “{query}”.</p><button onClick={() => setQuery("")}>Clear search</button></div>}
      </div>
      {notes.length > 0 && <p className="hp-note-hint">{query ? `${filteredNotes.length} of ${notes.length}` : notes.length} saved {notes.length === 1 ? "note" : "notes"} · Select a note to read or edit</p>}
    </div>
    </div>
    {editing && <ModalSurface ariaLabel="Edit note" backdropClassName="modal-backdrop" className="hp-modal" onClose={closeEditor}>
      <h2>{notes.some(n => n.id === editing.id) ? "Edit note" : "New note"}</h2>
      <form onSubmit={e => { e.preventDefault(); void save(editing); }}>
        <label>Note title<input maxLength={160} value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} placeholder="Give it a name" /></label>
        <label>Note text<textarea required rows={12} maxLength={50_000} value={editing.text} onChange={e => setEditing({ ...editing, text: e.target.value })} /></label>
        {feedback(editor)}
        <div className="hp-actions">
          <button className="primary-button" disabled={home.busy || !editing.text.trim()}>Save note</button>
          <button type="button" disabled={home.busy} onClick={closeEditor}>Close</button>
          {notes.some(n => n.id === editing.id) && <button type="button" disabled={home.busy} onClick={() => { if (window.confirm("Delete this note?")) void save(editing, true); }}>Delete note</button>}
          {editing.revision !== snapshot.revision && <button type="button" disabled={home.busy} onClick={() => setEditing(recover(editing))}>Keep draft against latest version</button>}
        </div>
      </form>
    </ModalSurface>}
  </section>;
}
