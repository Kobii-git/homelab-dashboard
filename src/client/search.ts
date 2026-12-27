// Keep this entry independent of React and the private dashboard. The template
// stays inert until it has a working submit handler, even if this script fails.
function preference(key: string) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

function startSearch() {
  if (preference("homelab-dashboard-mode") === "operations") return;
  const template = document.querySelector<HTMLTemplateElement>("#public-search")!;
  const home = template.content.querySelector("main")!;
  const form = home.querySelector("form")!;
  const input = form.querySelector("input")!;
  const sidebar = preference("homelab-sidebar");
  home.classList.add(sidebar === "compact" || sidebar === "hidden" ? "sidebar-" + sidebar : "sidebar-full");
  document.documentElement.dataset.theme = preference("homelab-theme") === "light" ? "light" : "dark";

  form.addEventListener("submit", event => {
    event.preventDefault();
    const query = input.value.trim();
    if (query) window.open("https://www.google.com/search?q=" + encodeURIComponent(query), "_blank", "noopener,noreferrer");
    else input.focus();
  });
  template.replaceWith(template.content);
  performance.mark("home-search-ready");
}

startSearch();
