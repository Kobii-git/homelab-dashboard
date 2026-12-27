import type { HomeLayout, HomepageSnapshot, WorkspaceId } from "../../../shared/homepage";

export function workspaceShortcuts(snapshot: HomepageSnapshot, workspace: WorkspaceId, selection: HomeLayout["centerShortcuts"], surface: "center" | "sidebar") {
  // Older homepages selected individual links. Keep that saved selection intact,
  // but show top-level folders in the new folder bar instead of loose link tiles.
  const folderSelection = surface === "center" && selection?.bookmarkIds.length && !selection.collectionIds.length ? null : selection;
  const folderIds = folderSelection && new Set(folderSelection.collectionIds);
  const linkIds = selection && new Set(selection.bookmarkIds);
  const folders = surface !== "center" ? [] : snapshot.data.collections.filter(c => c.workspaceId === workspace &&
    (folderIds ? folderIds.has(c.id) : c.parentId === null))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const links = surface !== "sidebar" ? [] : snapshot.bookmarks.filter(b => b.workspaceId === workspace && !b.deletedAt &&
    (linkIds ? linkIds.has(b.id) : b.collectionId === null))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return { folders, links };
}
