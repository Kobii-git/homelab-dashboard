import { Component, Suspense, type ReactNode } from "react";
import { requestProtectedReload } from "../lib/unsavedChanges";

class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <section className="hp-card" role="alert">
      <h2>This view could not load</h2>
      <p>The connection may be unavailable or the application may have updated.</p>
      <button type="button" onClick={requestProtectedReload}>Reload application</button>
    </section> : this.props.children;
  }
}
export function LazyView({ children, fallback = <p role="status">Loading view…</p> }: { children: ReactNode; fallback?: ReactNode }) {
  return <ViewBoundary><Suspense fallback={fallback}>{children}</Suspense></ViewBoundary>;
}
