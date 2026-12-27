import { createContext, useContext, useLayoutEffect, useRef, type RefObject } from "react";
import { searchProviders } from "../dashboard/DashboardLaunchpad";
import { Search } from "lucide-react";

// Transfer an in-progress query once, across the switch from public startup to Home.
// Neither the query nor the selection is saved to browser storage.
export function captureSearch(input: HTMLInputElement) {
  return {
    value: input.value, focused: document.activeElement === input,
    buttonFocused: document.activeElement === input.form?.querySelector("button[type=submit]"),
    start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection
  };
}
export type SearchDraft = ReturnType<typeof captureSearch>;

export function restoreSearch(input: HTMLInputElement, source: SearchDraft) {
  input.value = source.value;
  if (source.focused) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(source.start, source.end, source.direction ?? undefined);
  } else if (source.buttonFocused) {
    input.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.focus({ preventScroll: true });
  }
}
export const StartupSearch = createContext<RefObject<SearchDraft | null> | null>(null);

export function GoogleSearch({ startup, alternative }: {
  startup?: RefObject<HTMLInputElement | null>;
  alternative?: keyof typeof searchProviders;
}) {
  const provider = alternative && alternative !== "google" ? searchProviders[alternative] : null;
  const previous = useContext(StartupSearch);
  const home = useRef<HTMLInputElement>(null);
  const input = startup ?? home;
  useLayoutEffect(() => {
    // Read at commit so typing while React renders is preserved too.
    const early = document.querySelector<HTMLInputElement>("#early-home input");
    if (early && input.current) {
      restoreSearch(input.current, captureSearch(early));
      return;
    }
    if (!previous?.current || !home.current) return;
    const source = previous.current;
    previous.current = null;
    restoreSearch(home.current, source);
  }, [input, previous]);
  function search(url: string) {
    const query = input.current?.value.trim();
    if (query) window.open(url + encodeURIComponent(query), "_blank", "noopener,noreferrer");
    else input.current?.focus();
  }
  return <form className="hp-google-search" role="search" aria-label="Google" onSubmit={event => {
    event.preventDefault();
    search(searchProviders.google.url);
  }}>
    <span className="hp-google-mark" aria-hidden="true">G</span>
    <input ref={input} type="search" aria-label="Search Google" autoComplete="off" placeholder="Search Google…" />
    <button className="primary-button" type="submit" aria-label="Search Google"><Search size={18} /><span>Search</span></button>
    {provider && <button className="hp-search-alternative" type="button" aria-label={`Search with ${provider.label}`}
      onClick={() => search(provider.url)}>{provider.label}</button>}
  </form>;
}
