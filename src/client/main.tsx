import ReactDOM from "react-dom/client";
import { App } from "./App";
import { ToastProvider } from "./lib/toast";
import "./styles/app.css";
import { beginStartup } from "./startupSession";

// Explicit updates go straight to the network even if an older worker is active.
if (location.search === "?fresh=1") history.replaceState(null, "", location.pathname + location.hash);

const checkSession = beginStartup();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <ToastProvider>
    <App checkSession={checkSession} />
  </ToastProvider>
);
