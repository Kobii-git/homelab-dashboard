import { confirmDiscard } from "../../lib/unsavedChanges";
import { preferences } from "../../lib/preferences";
import { useSyncExternalStore } from "react";
import type { WorkspaceId } from "../../../shared/homepage";

const eventName = "homepage:workspace";
function subscribe(update: () => void) {
  window.addEventListener(eventName, update);
  return () => {
    window.removeEventListener(eventName, update);
  };
}
function current(): WorkspaceId {
  return preferences.getItem("homepage-workspace") === "work" ? "work" : "home";
}
function select(workspace: WorkspaceId) {
  if (workspace === current() || !confirmDiscard("prompt") || !confirmDiscard("settings.workspace")) return;
  preferences.setItem("homepage-workspace", workspace);
  window.dispatchEvent(new Event(eventName));
}
export function useHomepageWorkspace() {
  return [useSyncExternalStore(subscribe, current), select] as const;
}
