import { useLayoutEffect, useState, type RefObject } from "react";

export function useAnchoredPosition(anchor: HTMLElement, panel: RefObject<HTMLElement | null>, nested = false, alignEnd = false) {
  const [position, setPosition] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    function place() {
      if (!panel.current) return;
      const rect = anchor.getBoundingClientRect();
      const { width, height } = panel.current.getBoundingClientRect();
      // CSS zoom changes measured viewport coordinates, but not fixed-position offsets.
      const scale = width / panel.current.offsetWidth || 1;
      const left = nested ? (rect.right + width + 4 <= window.innerWidth - 8 ? rect.right + 4 : rect.left - width - 4)
        : alignEnd ? rect.right - width : rect.left;
      const top = nested ? rect.top - 6 : rect.bottom + 4;
      setPosition({ left: Math.max(8, Math.min(left, window.innerWidth - width - 8)) / scale, top: Math.max(8, Math.min(top, window.innerHeight - height - 8)) / scale });
    }
    place();
    // Focus and a parent popup's layout can settle after the first animation frame.
    // Recheck after the next paint, then rely on observers rather than continuous polling.
    let frame = window.requestAnimationFrame(() => {
      place();
      frame = window.requestAnimationFrame(place);
    });
    const observer = new ResizeObserver(place);
    observer.observe(anchor);
    if (panel.current) observer.observe(panel.current);
    // A parent popup can move after a nested popup's first layout pass.
    // Position changes do not trigger ResizeObserver, particularly in WebKit.
    const parentPopup = anchor.closest('[role="menu"]');
    const parentPosition = new MutationObserver(place);
    if (parentPopup) parentPosition.observe(parentPopup, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { observer.disconnect(); parentPosition.disconnect(); window.cancelAnimationFrame(frame); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [anchor, panel, nested, alignEnd]);
  return position;
}
