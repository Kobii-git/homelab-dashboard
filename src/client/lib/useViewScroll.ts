import { useLayoutEffect, useRef } from "react";

export function useViewScroll(key: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const element = ref.current;
    if (!key || !element) { positions.current.clear(); return; }
    const top = positions.current.get(key) ?? 0;
    // Lazy views can initially be shorter than their saved position.
    const observer = new MutationObserver(restore);
    function restore() {
      if (!element) return;
      element.scrollTop = top;
      if (element.scrollTop >= top - 1) observer.disconnect();
    }
    const stop = () => observer.disconnect();
    const remember = () => { positions.current.set(key, element.scrollTop); };
    if (top) observer.observe(element, { childList: true, subtree: true });
    restore();
    const timer = window.setTimeout(stop, 3000);
    element.addEventListener("scroll", remember);
    const interactions = ["pointerdown", "wheel", "keydown"];
    interactions.forEach(type => element.addEventListener(type, stop));
    return () => {
      stop();
      clearTimeout(timer);
      element.removeEventListener("scroll", remember);
      interactions.forEach(type => element.removeEventListener(type, stop));
    };
  }, [key]);
  return ref;
}
