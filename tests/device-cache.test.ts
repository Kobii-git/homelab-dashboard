import { expect, it } from "vitest";
import { offlineHome, safeLink } from "../src/client/lib/deviceCache";
import { defaultHomepage, type HomepageSnapshot } from "../src/shared/homepage";

it("limits the offline copy to active HTTP links and explicitly selected workspace text", () => {
  const data = defaultHomepage();
  data.workspaces.home.notes = "Sample note";
  data.prompts.push({ workspaceId: "home", id: "sample", title: "Prompt", text: "Sample prompt" });
  const base = {
    workspaceId: "home", id: "fixture", name: "Example", url: "https://example.test/", notes: "Bookmark details",
    favorite: true, collectionId: null, readingState: "none", deletedAt: null, updatedAt: "", sortOrder: 0
  } as const;
  const snapshot: HomepageSnapshot = { data, revision: 1, assets: [], bookmarks: [
    base, { ...base, id: "trash", deletedAt: "2026-01-01" }, { ...base, id: "invalid", url: "file:///test" }
  ] };
  const projection = offlineHome(snapshot, false);
  expect(projection).toEqual({ links: { home: [{ name: base.name, url: base.url, favorite: true, group: "" }], work: [] } });
  const extended = offlineHome(snapshot, true);
  expect(extended.notes?.home[0].text).toBe("Sample note");
  expect(JSON.stringify(extended)).not.toMatch(/Sample prompt|Bookmark details/);
  expect(safeLink("https://user@example.test/")).toBe(false);
  expect(safeLink("javascript:void(0)")).toBe(false);
});
