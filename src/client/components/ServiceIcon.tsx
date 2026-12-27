import { useEffect, useRef, useState } from "react";
import type { DashboardResource } from "../../shared/types";
import { IconFrame } from "./SiteIcon";

/** Failed URLs stay quiet across polling renders and repeated service entries. */
const failedSources = new Set<string>();

// A slow icon provider can occupy every HTTP/1 connection to the app, including
// the connections needed by a new tab to check its session. Keep slots available.
const waiting = new Set<() => void>();
let active = 0;
function drainIcons() {
  if (document.hidden) return;
  for (const start of waiting) {
    if (active >= 2) break;
    waiting.delete(start);
    start();
  }
}

function queueIcon(source: string, loaded: () => void) {
  let cancel: (() => void) | undefined;
  function start() {
    if (failedSources.has(source)) return;
    active++;
    const image = new Image();
    const timeout = window.setTimeout(() => finish("timeout"), 3500);
    function finish(result: "loaded" | "error" | "timeout" | "cancel") {
      window.clearTimeout(timeout);
      cancel = undefined;
      image.onload = image.onerror = null;
      if (result === "loaded") loaded();
      else {
        image.removeAttribute("src");
        if (result === "error") failedSources.add(source);
      }
      active--;
      // Let a view change remove the rest of the old queue before filling slots.
      queueMicrotask(drainIcons);
    }
    cancel = () => finish("cancel");
    image.fetchPriority = "low";
    image.onload = () => finish("loaded");
    image.onerror = () => finish("error");
    image.src = source;
  }
  waiting.add(start);
  document.addEventListener("visibilitychange", drainIcons);
  drainIcons();
  return () => {
    waiting.delete(start);
    cancel?.();
    if (!waiting.size) document.removeEventListener("visibilitychange", drainIcons);
  };
}

export function iconSlug(value: string): string {
  return value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function ServiceIcon({ resource, size = 40 }: {
  resource: Pick<DashboardResource, "name" | "icon" | "url" | "color"> & { id?: string };
  size?: number;
}) {
  const source = resource.id ? `/api/resources/${encodeURIComponent(resource.id)}/icon` : undefined;
  const frame = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    if (!source || !frame.current || failedSources.has(source)) return;
    const start = () => queueIcon(source, () => setLoaded(source));
    if (!("IntersectionObserver" in window)) return start();
    let cancel: (() => void) | undefined;
    const observer = new IntersectionObserver(entries => {
      if (frame.current && !cancel && entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        cancel = start();
      }
    }, { rootMargin: "160px" });
    observer.observe(frame.current);
    return () => { observer.disconnect(); cancel?.(); };
  }, [source]);
  return <IconFrame frameRef={frame} name={resource.name} size={size} src={source === loaded ? source : undefined}
    onError={() => { if (source) failedSources.add(source); }} />;
}
