import { useEffect, useState } from "react";
import { onResume } from "../lib/refresh";
import { apiGet } from "../lib/api";
import { requestProtectedReload } from "../lib/unsavedChanges";
import type { BuildInfo } from "../../shared/version";
import { getClientBuildInfo, isNewBuild } from "../lib/buildInfo";

export function BuildBadge({ className = "", showBuild = false }: { className?: string; showBuild?: boolean }) {
  const [client] = useState(getClientBuildInfo);
  const [server, setServer] = useState<BuildInfo>(client);
  const [shellUpdated, setShellUpdated] = useState(false);
  const changed = shellUpdated || isNewBuild(client, server);

  useEffect(() => {
    if (!showBuild || !import.meta.env.PROD || !window.isSecureContext || !navigator.serviceWorker) return;
    const workers = navigator.serviceWorker;
    let previous = workers.controller;
    const onChange = () => {
      if (previous && previous !== workers.controller) setShellUpdated(true);
      previous = workers.controller;
    };
    workers.addEventListener("controllerchange", onChange);
    void workers.register("/home-worker.js", { updateViaCache: "none" }).catch(() => {
      // Storage restrictions and unsupported browsers keep the ordinary network path.
    });
    return () => workers.removeEventListener("controllerchange", onChange);
  }, [showBuild]);

  useEffect(() => {
    let active = true;
    let pending = false;
    const controller = new AbortController();
    const checkVersion = () => {
      if (pending || document.hidden) return Promise.resolve(false);
      pending = true;
      return apiGet<BuildInfo>(showBuild ? "/api/build" : "/api/version", { signal: controller.signal })
        .then((payload) => {
          if (active) setServer(payload);
          return true;
        })
        .catch(() => false).finally(() => { pending = false; });
    };
    checkVersion();
    const unsubscribe = onResume(checkVersion);
    return () => {
      active = false;
      controller.abort();
      unsubscribe();
    };
  }, [showBuild]);

  return (
    <span className={`build-identity ${className}`.trim()}>
      <a
        className="build-badge"
        href="https://github.com/Kobii-git/homelab-dashboard/blob/main/CHANGELOG.md"
        rel="noopener noreferrer"
        target="_blank"
        title="Version of the app loaded in this browser · View changelog"
      >
        v{client.version}{showBuild && /^[a-f0-9]{7}$/i.test(client.gitSha) ? ` · ${client.gitSha}` : ""}
      </a>
      {changed && <button type="button" className="build-refresh" onClick={requestProtectedReload}>
        {server.version !== client.version ? `Reload for v${server.version}` : "Reload for updated build"}
      </button>}
    </span>
  );
}
