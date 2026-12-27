import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { ModalSurface } from "../components/ModalSurface";

const editors = new Map<string, { label: string; domain: string }>();
const listeners = new Set<() => void>();
let revision = 0;
function publish() { revision += 1; listeners.forEach(listener => listener()); }
function matchesDomain(editor: string, domain?: string) {
  return !domain || editor === domain || editor.startsWith(domain + ".");
}
export function hasUnsavedChanges(domain?: string) {
  return [...editors.values()].some(editor => matchesDomain(editor.domain, domain));
}
export function confirmDiscard(domain?: string) {
  const labels = [...new Set([...editors.values()].filter(editor => matchesDomain(editor.domain, domain)).map(editor => editor.label))];
  return !labels.length || window.confirm(`Discard unsaved changes in ${labels.join(", ")}? Cancel to stay and save.`);
}
export function useUnsavedChanges(label: string, dirty: boolean, domain = "homepage") {
  const id = useId();
  useEffect(() => {
    if (dirty) { editors.set(id, { label, domain }); publish(); }
    return () => { if (editors.delete(id)) publish(); };
  }, [id, label, dirty, domain]);
}
function reloadApplication() {
  if (navigator.serviceWorker?.controller && location.pathname === "/" && !location.search) {
    location.replace("/?fresh=1" + location.hash);
  } else window.location.reload();
}
export function requestProtectedReload() {
  if (!editors.size) reloadApplication();
  else window.dispatchEvent(new Event("homelab:reload-requested"));
}
export function ReloadProtection() {
  useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => revision);
  const [open, setOpen] = useState(false);
  const labels = [...new Set([...editors.values()].map(editor => editor.label))];
  useEffect(() => {
    const request = () => setOpen(true);
    window.addEventListener("homelab:reload-requested", request);
    return () => window.removeEventListener("homelab:reload-requested", request);
  }, []);
  useEffect(() => {
    if (!labels.length) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [labels.length]);
  return open ? <ModalSurface ariaLabel="Unsaved changes" backdropClassName="modal-backdrop" className="hp-modal" onClose={() => setOpen(false)}>
    <h2>Save your changes before reloading</h2>
    <p>Reloading will discard unsaved edits in {labels.join(", ") || "your editors"}.</p>
    <div className="hp-actions">
      <button type="button" autoFocus onClick={() => setOpen(false)}>Stay and save</button>
      <button type="button" onClick={() => { editors.clear(); publish(); setOpen(false); window.setTimeout(reloadApplication, 0); }}>Discard edits and reload</button>
    </div>
  </ModalSurface> : null;
}
