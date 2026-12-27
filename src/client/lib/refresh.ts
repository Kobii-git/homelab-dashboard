// Collapse rapid tab switches after a successful read. Keep a trailing check for
// changes made during the burst. Reconnect, manual refresh and retries bypass it.
export function onResume(refresh: () => Promise<boolean>) {
  let lastSuccess = -Infinity;
  let trailing: number | undefined;
  let pending = false;
  async function run() {
    clearTimeout(trailing);
    if (pending || document.hidden) return;
    pending = true;
    try { lastSuccess = await refresh() ? Date.now() : -Infinity; }
    finally { pending = false; }
  }
  function focus() {
    if (pending || document.hidden) return;
    const delay = lastSuccess + 1500 - Date.now();
    if (delay <= 0) void run();
    else { clearTimeout(trailing); trailing = window.setTimeout(run, delay); }
  }
  window.addEventListener("focus", focus);
  window.addEventListener("online", run);
  document.addEventListener("visibilitychange", focus);
  return () => {
    clearTimeout(trailing);
    window.removeEventListener("focus", focus);
    window.removeEventListener("online", run);
    document.removeEventListener("visibilitychange", focus);
  };
}
