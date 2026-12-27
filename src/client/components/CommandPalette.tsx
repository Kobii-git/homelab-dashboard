import { ArrowRight, CornerDownLeft, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DashboardResource } from "../../shared/types";
import type { HomepageBookmark } from "../../shared/homepage";
import { refreshHomepage, useHomepageError, useHomepageSnapshot } from "../features/homepage/useHomepage";
import { SiteIcon } from "./SiteIcon";
import { bookmarkHostname } from "../lib/bookmarks";
import { serviceAddress, statusFor } from "../lib/format";
import { ServiceIcon } from "./ServiceIcon";
import { ModalSurface } from "./ModalSurface";

export type PaletteCommand = {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
};

type PaletteItem =
  | { type: "service"; resource: DashboardResource }
  | { type: "bookmark"; resource: HomepageBookmark }
  | { type: "command"; command: PaletteCommand };

function itemKey(item: PaletteItem) {
  return item.type === "command" ? `command:${item.command.id}` : `${item.type}:${item.resource.id}`;
}

export function CommandPalette({
  open,
  onClose,
  resources,
  serviceStatus,
  commands,
  onLaunch
}: {
  open: boolean;
  onClose: () => void;
  resources: DashboardResource[];
  serviceStatus: "loading" | "ready" | "unavailable";
  commands: PaletteCommand[];
  onLaunch: (resource: Pick<DashboardResource, "id" | "name" | "url">) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const home = useHomepageSnapshot(open);
  const error = useHomepageError();
  useEffect(() => { if (open && !home && !error) void refreshHomepage(); }, [open, home, error]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return [];
    const needle = query.trim().toLowerCase();

    const services = resources
      .filter((resource) => {
        if (resource.purpose === "bookmark") return false;
        if (!needle) return true;
        return [resource.name, resource.url, resource.host, resource.kind, resource.description]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      })
      .slice(0, 8)
      .map((resource): PaletteItem => ({ type: "service", resource }));

    const bookmarks: PaletteItem[] = [];
    for (const resource of home?.bookmarks ?? []) {
      if (bookmarks.length === 8) break;
      if (!resource.deletedAt && (!needle || `${resource.name} ${resource.url}`.toLowerCase().includes(needle))) {
        bookmarks.push({ type: "bookmark", resource });
      }
    }
    const actions = commands
      .filter((command) => !needle || command.label.toLowerCase().includes(needle))
      .map((command): PaletteItem => ({ type: "command", command }));

    return [...services, ...bookmarks, ...actions];
  }, [open, home, query, resources, commands]);

  const active = selected === null ? (items.length ? 0 : -1) : items.findIndex(item => itemKey(item) === selected);
  const missing = selected !== null && active === -1;
  useLayoutEffect(() => {
    if (!open) { setQuery(""); setSelected(null); return; }
    if (selected === null && items.length) setSelected(itemKey(items[0]));
  }, [open, selected, items]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, selected]);

  if (!open) {
    return null;
  }

  function pick(item: PaletteItem) {
    onClose();
    if (item.type !== "command") {
      onLaunch(item.resource);
    } else {
      item.command.run();
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (items.length) setSelected(itemKey(items[Math.min(items.length - 1, active + 1)]));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length) setSelected(itemKey(items[Math.max(0, active - 1)]));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[active];
      if (item) pick(item);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  }

  return (
    <ModalSurface
      ariaLabel="Command palette"
      backdropClassName="palette-backdrop"
      className="command-palette"
      initialFocusRef={inputRef}
      onClose={onClose}
    >
        <div className="palette-input">
          <Search size={17} />
          <input
            ref={inputRef}
            role="combobox" aria-label="Search services and actions" aria-expanded="true"
            aria-controls="palette-results" aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `palette-item-${active}` : undefined}
            value={query}
            placeholder="Search services and actions…"
            onChange={(event) => { setSelected(null); setQuery(event.target.value); }}
            onKeyDown={onKeyDown}
          />
          <kbd>esc</kbd>
        </div>
        <div role="status" className="muted-copy">
          {missing && "The selected result is unavailable. Use the arrow keys to choose another. "}
          {serviceStatus !== "ready" && (serviceStatus === "loading" ? "Loading services… " : "Services unavailable. ")}
          {!home && (error ? "Bookmarks unavailable." : "Loading bookmarks…")}
          {!items.length && home && serviceStatus === "ready" && !missing && "No matches."}
        </div>
        <div className="palette-results" id="palette-results" role="listbox" aria-label="Results" ref={listRef}>
          {items.map((item, index) => {
            const isActive = index === active;
            const option = {
              role: "option", id: `palette-item-${index}`, "aria-selected": isActive, tabIndex: -1,
              onMouseMove: () => setSelected(itemKey(item)),
            };

            if (item.type === "bookmark") {
              const { id, name, url } = item.resource;
              return <button key={`b-${id}`} {...option} data-index={index}
                className={`palette-row ${isActive ? "active" : ""}`} type="button"
                onClick={() => pick(item)}>
                <SiteIcon name={name} url={url} size={28} />
                <span className="palette-copy"><strong>{name}</strong><small>{bookmarkHostname(url)}</small></span>
                <CornerDownLeft size={14} className="palette-enter" />
              </button>;
            }

            if (item.type === "service") {
              const status = statusFor(item.resource);
              return (
                <button
                  key={`s-${item.resource.id}`}
                  {...option} data-index={index}
                  className={`palette-row ${isActive ? "active" : ""}`}
                  type="button"
                  onClick={() => pick(item)}
                >
                  <ServiceIcon resource={item.resource} size={28} />
                  <span className="palette-copy">
                    <strong>{item.resource.name}</strong>
                    <small>{serviceAddress(item.resource)}</small>
                  </span>
                  <span className={`svc-dot dot-${status}`} aria-label={status} />
                  {item.resource.url ? <CornerDownLeft size={14} className="palette-enter" /> : null}
                </button>
              );
            }

            return (
              <button
                key={`c-${item.command.id}`}
                {...option} data-index={index}
                className={`palette-row palette-command ${isActive ? "active" : ""}`}
                type="button"
                onClick={() => pick(item)}
              >
                <ArrowRight size={16} />
                <span className="palette-copy">
                  <strong>{item.command.label}</strong>
                  {item.command.hint ? <small>{item.command.hint}</small> : null}
                </span>
              </button>
            );
          })}
        </div>
    </ModalSurface>
  );
}
