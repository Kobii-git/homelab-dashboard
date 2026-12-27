import type { HomeLayout, HomepageData } from "./homepage.js";

// The browser only needs the defaults and display helpers. Keep runtime validation on the server.
export const widgetIds = [
  "favorites",
  "bookmarks",
  "weather",
  "notes",
  "prompts",
  "reading",
  "timer",
  "agenda",
  "tasks",
  "mail",
  "media",
  "storage",
  "services",
  "releases",
] as const;

export function defaultLayout(work: boolean): HomeLayout {
  return {
    accent: "blue",
    background: "none",
    colorStyle: "minimal",
    spacing: "comfortable",
    shortcutStyle: "tiles",
    centerShortcuts: null,
    sidebarShortcuts: null,
    clock: "digital",
    widgets: widgetIds.map((id) => ({
      id,
      enabled:
        ["favorites", "bookmarks"].includes(id) ||
        (!work && id === "services") ||
        (work && ["notes", "prompts", "reading", "timer"].includes(id)),
      size: ["favorites", "bookmarks", "services"].includes(id)
        ? "wide"
        : "normal",
      presentation: "section",
    })),
  };
}

export function collectionLabel(data: HomepageData, id: string | null): string {
  const parts: string[] = [];
  let next = id;
  for (let i = 0; next && i < 20; i++) {
    const c = data.collections.find((c) => c.id === next);
    if (!c) break;
    parts.unshift(c.name);
    next = c.parentId;
  }
  return parts.join(" / ") || "Unfiled";
}
