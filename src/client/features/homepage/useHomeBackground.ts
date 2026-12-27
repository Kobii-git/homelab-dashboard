import { useContext, useEffect, useState } from "react";
import type { WorkspaceId } from "../../../shared/homepage";
import { loadSection, saveSection } from "../../lib/deviceCache";
import { backgroundImage } from "./backgrounds";
import { DeviceContext } from "./useDeviceCache";
import { fileBase64 } from "./useHomepage";

// Uploaded PNGs have content-addressed IDs. Store at most the selected image per
// workspace. Never expose private images through the public service worker.
export function useHomeBackground(workspace: WorkspaceId, asset: string, revision?: number) {
  const session = useContext(DeviceContext);
  const name = workspace === "home" ? "background-home" : "background-work";
  const [loaded, setLoaded] = useState<{ asset: string; image?: string }>();
  const cacheable = session && /^asset:[a-f0-9]{64}$/.test(asset);
  useEffect(() => {
    if (!session || !cacheable || revision === undefined || loaded?.asset === asset) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const saved = await loadSection(session, name).catch(() => undefined);
      if (signal.aborted) return;
      let png = saved?.asset === asset ? saved.png : "";
      if (!png) {
        const response = await fetch("/api/homepage/assets/" + asset.slice(6), {
          signal, credentials: "same-origin", redirect: "error"
        });
        if (!response.ok || response.headers.get("content-type") !== "image/png" ||
          Number(response.headers.get("content-length")) > 4 * 1024 * 1024) throw new Error();
        const blob = await response.blob();
        if (signal.aborted || blob.size > 4 * 1024 * 1024) return;
        png = await fileBase64(blob);
        if (!signal.aborted) void saveSection(session, name, { asset, png }, revision).catch(() => {});
      }
      if (!signal.aborted) setLoaded({ asset, image: `linear-gradient(var(--hp-overlay),var(--hp-overlay)),url("data:image/png;base64,${png}")` });
    };
    void load().catch(() => { if (!signal.aborted) setLoaded({ asset }); });
    return () => controller.abort();
  }, [cacheable, name, session, asset, revision, loaded?.asset]);
  if (cacheable && loaded?.asset !== asset) return undefined;
  return cacheable && loaded?.image || backgroundImage(asset);
}
