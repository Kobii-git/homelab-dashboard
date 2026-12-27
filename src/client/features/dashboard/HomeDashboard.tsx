import { useEffect, useState, type DragEvent } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { BrowserHomepage } from "../homepage/BrowserHomepage";
import { ServiceCard } from "./ServiceCard";
import { ServiceDrawer } from "../../components/ServiceDrawer";
import type { DashboardProps } from "./dashboardProps";
import type { DashboardResource } from "../../../shared/types";
import { isBookmark } from "../../lib/bookmarks";
import { apiGet } from "../../lib/api";
import { SavedLinks } from "../homepage/OfflineDashboard";
import type { SavedDirectory } from "../../lib/deviceCache";
import type { DeviceFavorites } from "../homepage/useDeviceFavorites";

export function HomeDashboard(props: DashboardProps & {
  cachePreview?: SavedDirectory;
  deviceFavorites: DeviceFavorites | null;
  servicesFailed: boolean;
  settingsStatus: "ready" | "loading" | "unavailable";
  onBrowseServices: () => void;
  inspectId: string | null;
  onInspected: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DashboardResource | null>(null);
  const [retry, setRetry] = useState(0);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; container: string } | null>(null);
  const resources = [...props.data.dashboard.groups.flatMap(group => group.resources), ...props.data.dashboard.ungroupedResources].filter(r => !isBookmark(r));
  const inspected = resources.find(r => r.id === inspectedId);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (props.inspectId) { setInspectedId(props.inspectId); props.onInspected(); }
  }, [props.inspectId, props.onInspected]);
  useEffect(() => {
    setDetailError(null);
    if (!inspectedId) { setDetail(null); return; }
    setDetail(previous => previous?.id === inspectedId ? previous : null);
    const controller = new AbortController();
    setDetailLoading(true);
    apiGet<DashboardResource>(`/api/resources/${encodeURIComponent(inspectedId)}`, { signal: controller.signal }).then(items => {
      if (!controller.signal.aborted) setDetail(items);
    }).catch(e => { if (!controller.signal.aborted) setDetailError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [inspectedId, props.data, retry]);
  function open(resource: DashboardResource) {
    if (!resource.url) return;
    try {
      const url = new URL(resource.url);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("Unsafe service URL");
      window.open(url.toString(), "_blank", "noopener,noreferrer");
    } catch { setError("This service URL could not be opened."); }
  }
  async function run(resource: DashboardResource) {
    setChecking(resource.id); setError(null);
    try { await props.onRunCheck(resource); } catch (e) { setError(e instanceof Error ? e.message : "Check failed"); }
    finally { setChecking(null); }
  }
  function drop(container: string, items: DashboardResource[], target: string | null, event: DragEvent) {
    event.preventDefault();
    if (!drag || drag.container !== container) { setDrag(null); return; }
    const ids = items.map(r => r.id);
    const next = ids.filter(id => id !== drag.id);
    let at = target ? next.indexOf(target) : next.length;
    if (at < 0) at = next.length;
    else if (target) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX > box.left + box.width / 2) at += 1; }
    next.splice(at, 0, drag.id); setDrag(null);
    if (next.join() !== ids.join()) void props.onReorder(next);
  }
  const cards = (container: string, items: DashboardResource[]) => <div className="svc-collection density-grid"
    onDragOver={e => { if (drag?.container === container) e.preventDefault(); }} onDrop={e => drop(container, items, null, e)}>
    {items.map(resource => <ServiceCard key={resource.id} resource={resource} density="grid" checking={checking === resource.id}
      draggable dragging={drag?.id === resource.id} onOpen={open} onInspect={item => setInspectedId(item.id)}
      onFavorite={item => void props.onPatchResource(item.id, { favorite: !item.favorite })} onRunCheck={item => void run(item)}
      onDragStart={e => { e.dataTransfer.effectAllowed = "move"; setDrag({ id: resource.id, container }); }}
      onDragOver={e => { if (drag?.container === container) e.preventDefault(); }}
      onDrop={e => { e.stopPropagation(); drop(container, items, resource.id, e); }} onDragEnd={() => setDrag(null)} />)}
  </div>;
  const ungrouped = props.data.dashboard.ungroupedResources.filter(r => !isBookmark(r));
  const preview = !props.ready && props.cachePreview?.directory;
  const directory = <><div className="hp-service-groups">
    {preview ? <>
      <p role="status">{props.servicesFailed ? "Saved services · Health unavailable" : "Saved services · Checking health…"}</p>
      <SavedLinks links={[...preview.ungroupedResources, ...preview.groups.flatMap(group => group.resources)]
        .map(item => ({ name: item.name, url: item.url ?? "", favorite: item.favorite, group: "" }))} />
    </> : !props.ready ? <p role="status">{props.servicesFailed ? "Services unavailable" : "Loading services…"}</p> : <>
      {ungrouped.length > 0 && cards("ungrouped", ungrouped)}
      {props.data.dashboard.groups.map(group => {
        const items = group.resources.filter(r => !isBookmark(r));
        return items.length ? <section className="service-group" key={group.id}><div className="service-group-header">
          <button className="group-toggle" type="button" aria-expanded={!group.collapsed} onClick={() => props.onPatchGroup(group.id, { collapsed: !group.collapsed })}>
            {group.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}<h3>{group.name}</h3>
          </button></div>{!group.collapsed && cards(group.id, items)}</section> : null;
      })}
      {!resources.length && <p className="muted-copy">Add your first service with Manage services.</p>}
    </>}
  </div></>;
  return <main className="view-shell dashboard-view launchpad-view homepage-shell">
    <BrowserHomepage username={props.username} now={now} settings={props.systemSettings} settingsStatus={props.settingsStatus} onBrowseServices={props.onBrowseServices} services={resources} servicesReady={props.ready} servicesFailed={props.servicesFailed} deviceFavorites={props.deviceFavorites}
      onOperations={() => props.onModeChange("operations")} onSettings={props.onOpenSettings} serviceDirectory={directory} onInspectService={r => setInspectedId(r.id)} />
    {error && !inspected && <p role="alert">{error}</p>}
    {inspected && <ServiceDrawer resource={detail?.id === inspected.id ? { ...detail, ...inspected, healthChecks: detail.healthChecks } : inspected}
      loading={detailLoading} retained={detail?.id === inspected.id} failure={detailError} actionError={error}
      onRetry={() => setRetry(value => value + 1)} checking={checking === inspected.id}
      onClose={() => { setInspectedId(null); setError(null); }} onOpen={open} onFavorite={r => void props.onPatchResource(r.id, { favorite: !r.favorite })}
      onRunCheck={r => void run(r)} onEdit={r => { setInspectedId(null); props.onEditService(r); }} />}
  </main>;
}
