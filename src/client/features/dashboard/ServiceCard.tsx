import type { DragEvent } from "react";
import { ExternalLink, Info, RefreshCw, Star } from "lucide-react";
import type { DashboardResource } from "../../../shared/types";
import { ServiceIcon } from "../../components/ServiceIcon";
import { Heartbeat } from "../../components/Heartbeat";
import { formatUptime, latestCheckedAt, latestLatency, relativeTime, resourceTicks, serviceAddress, statusFor, uptimePercent } from "../../lib/format";
type Density = "grid" | "list";
function monitoringLabel(resource: DashboardResource) {
  if (resource.monitoringMode === "disabled") return "off";
  if (resource.monitoringMode === "manual") return "manual";
  const latency = latestLatency(resource);
  return latency == null ? "—" : `${latency} ms`;
}
export function ServiceCard({
  resource,
  density,
  checking,
  draggable,
  dragging,
  onOpen,
  onInspect,
  onFavorite,
  onRunCheck,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: {
  resource: DashboardResource;
  density: Density;
  checking: boolean;
  draggable: boolean;
  dragging: boolean;
  onOpen: (resource: DashboardResource) => void;
  onInspect: (resource: DashboardResource) => void;
  onFavorite: (resource: DashboardResource) => void;
  onRunCheck: (resource: DashboardResource) => void;
  onDragStart: (event: DragEvent) => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  onDragEnd: () => void;
}) {
  const status = statusFor(resource);
  const ticks = resourceTicks(resource, density === "grid" ? 22 : 16);
  const uptime = uptimePercent(resource);
  const checked = latestCheckedAt(resource);
  const automatic = resource.monitoringMode === "auto";

  function activate() {
    if (resource.url) {
      onOpen(resource);
    } else {
      onInspect(resource);
    }
  }

  return (
    <article
      className={`svc-card svc-${status} ${dragging ? "is-dragging" : ""}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <button
        className="svc-primary"
        type="button"
        title={resource.url ? `Open ${resource.name}` : `Inspect ${resource.name}`}
        onClick={activate}
      >
        <header className="svc-top">
          <ServiceIcon resource={resource} size={40} />
          <span className="svc-name">
            <strong>{resource.name}</strong>
            <small>{serviceAddress(resource)}</small>
          </span>
          <span className={`svc-dot dot-${status}`} title={status} />
        </header>
        <Heartbeat ticks={ticks} slots={density === "grid" ? 22 : 16} className="svc-heartbeat" />
      </button>

      <footer className="svc-meta">
        <span className="svc-stat" title="Uptime across recent checks">{formatUptime(uptime)}</span>
        <span className="svc-stat" title="Latest latency">{monitoringLabel(resource)}</span>
        <span className="svc-stat svc-when" title="Last checked">{relativeTime(checked)}</span>

        <span className="svc-actions">
          <button
            className={`svc-action ${resource.favorite ? "is-active" : ""}`}
            type="button"
            aria-label={resource.favorite ? `Remove ${resource.name} from favorites` : `Add ${resource.name} to favorites`}
            onClick={() => onFavorite(resource)}
          >
            <Star size={14} fill={resource.favorite ? "currentColor" : "none"} />
          </button>
          {automatic ? (
            <button
              className="svc-action"
              type="button"
              aria-label={`Run all enabled health checks for ${resource.name}`}
              disabled={checking || (!resource.url && !resource.host)}
              onClick={() => onRunCheck(resource)}
            >
              <RefreshCw size={14} className={checking ? "spin" : ""} />
            </button>
          ) : null}
          <button className="svc-action" type="button" aria-label={`Show details for ${resource.name}`} onClick={(event) => { event.currentTarget.focus(); onInspect(resource); }}>
            <Info size={14} />
          </button>
          {resource.url ? (
            <button className="svc-action" type="button" aria-label={`Open ${resource.name} in a new tab`} onClick={() => onOpen(resource)}>
              <ExternalLink size={14} />
            </button>
          ) : null}
        </span>
      </footer>
    </article>
  );
}
