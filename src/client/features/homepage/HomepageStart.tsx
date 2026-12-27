import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { FolderPlus, Settings2 } from "lucide-react";
import type { WorkspaceId } from "../../../shared/homepage";
import { BookmarkMenu } from "./BookmarkMenu";
import type { HomepageController } from "./useHomepage";
import { workspaceShortcuts } from "./shortcuts";

export function HomepageStart({ home, workspace, onWorkspace, onCustomize, onManage, favorites }: {
  home: HomepageController;
  workspace: WorkspaceId;
  onWorkspace: (workspace: WorkspaceId) => void;
  onCustomize: () => void;
  onManage: () => void;
  favorites: ReactNode;
}) {
  const snapshot = home.snapshot;
  const folders = snapshot
    ? workspaceShortcuts(snapshot, workspace, snapshot.data.workspaces[workspace].layout.centerShortcuts, "center").folders
    : [];
  const bar = useRef<HTMLElement>(null);
  const [capacity, setCapacity] = useState(1);
  useLayoutEffect(() => {
    if (!bar.current) return;
    const observer = new ResizeObserver(([entry]) => setCapacity(Math.max(1, Math.floor(entry.contentRect.width / 148))));
    observer.observe(bar.current);
    return () => observer.disconnect();
  }, [Boolean(snapshot)]);
  const count = folders.length > capacity ? capacity - 1 : folders.length;
  const more = folders.slice(count);
  return <section className="hp-start" aria-label="Bookmarks and search">
    {(snapshot || favorites) && <div className="hp-bookmark-bar">
      {snapshot && <nav ref={bar} className="hp-folder-bar" aria-label="Bookmark folders">
        {folders.slice(0, count).map(folder => <BookmarkMenu key={`${workspace}-${folder.id}`} home={home} workspace={workspace} onWorkspace={onWorkspace} onManage={onManage} folder={folder} placement="below" />)}
        {more.length > 0 && <BookmarkMenu key={workspace} home={home} workspace={workspace} onWorkspace={onWorkspace}
          onManage={onManage} roots={more} label="More folders" placement="below" />}
        {!folders.length && <button type="button" className="hp-folder-empty" aria-label="Add bookmark folders" onClick={onManage}><FolderPlus size={16} /><span>Add folders</span></button>}
      </nav>}
      {favorites}
      {snapshot && <button type="button" className="hp-folder-settings" onClick={onCustomize} aria-label="Choose bookmark folders" title="Choose bookmark folders"><Settings2 size={16} /></button>}
    </div>}
  </section>;
}
