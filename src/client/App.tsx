import { preferences, useStorageUnavailable } from "./lib/preferences";
import { clearHomeModuleCache } from "./lib/homeModuleCache";
import type { SettingsSection } from "./features/settings/SettingsHub";
import { LazyView } from "./components/LazyView";
import { HomeDashboard } from "./features/dashboard/HomeDashboard";
import { DASHBOARD_MODE_KEY, DashboardModeSwitch, type DashboardMode } from "./features/dashboard/DashboardLaunchpad";
import { useHomepageWorkspace } from "./features/homepage/useHomepageWorkspace";
import { useViewScroll } from "./lib/useViewScroll";
import { onResume } from "./lib/refresh";
import { confirmDiscard, hasUnsavedChanges, ReloadProtection } from "./lib/unsavedChanges";
import { ServiceLauncher } from "./features/services/ServiceLauncher";
import { ModalSurface } from "./components/ModalSurface";
import { Gauge, LayoutDashboard, Server, Settings, Shield, StickyNote } from "lucide-react";
import { NoteDraftProvider } from "./features/homepage/Notes";
import { NotesPage } from "./features/homepage/NotesPage";
import { GoogleSearch, StartupSearch, captureSearch, type SearchDraft } from "./features/homepage/GoogleSearch";
import { advanceHomepageRevision, clearHomepageCache, getHomepageRevision, refreshAfterServiceWrite, refreshHomepage, type HomepageChangedDetail } from "./features/homepage/useHomepage";
import { TimesheetDraftProvider, useTimesheetDraftState } from "./features/homepage/TimesheetDrafts";
import { cacheId } from "./lib/deviceCache";
import { DeviceContext, useDeviceCache } from "./features/homepage/useDeviceCache";
import { OfflineDashboard } from "./features/homepage/OfflineDashboard";
import { useDeviceFavorites } from "./features/homepage/useDeviceFavorites";
import type { requestSession, SetupStatus } from "./startupSession";
import { FormEvent, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { AppSidebar } from "./components/AppSidebar";
import { BuildBadge } from "./components/BuildBadge";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { InlineSpinner } from "./components/Primitives";
const loadOperations = () => import("./features/dashboard/DashboardConsole").then(module => ({ default: module.DashboardConsole }));
const DashboardConsole = lazy(loadOperations);
const ServicesView = lazy(() => import("./features/services/ServicesView").then(module => ({ default: module.ServicesView })));
import { emptyAppData, type AppData, type AppView } from "./features/types";
const SettingsView = lazy(() => import("./features/settings/SettingsView").then(module => ({ default: module.SettingsView })));
const SettingsHub = lazy(() => import("./features/settings/SettingsHub").then(module => ({ default: module.SettingsHub })));
import {
  apiGet,
  apiSend,
  setReauthenticationHandler,
  type SystemSettingsDto
} from "./lib/api";
import { useAppChrome } from "./lib/appChrome";
import { statusFor } from "./lib/format";
import type { DashboardResource } from "../shared/types";
import type { DashboardDto } from "./lib/api";

const defaultSystemSettings: SystemSettingsDto = {
  autoPingIntervalSeconds: 60,
  dashboardUtilities: {
    searchEngine: "google",
    weather: { enabled: false, units: "metric", location: null },
    releases: { enabled: false, repositories: [] }
  },
  dashboardHome: {
    agendaEnabled: false,
    tasksEnabled: false,
    mailEnabled: false,
    mediaEnabled: false,
    storageEnabled: false,
    plexWidgetId: null,
    radarrWidgetId: null,
    mediaRegion: "ZA",
    mediaLanguage: "en-US",
    mediaLimit: 6
  }
};

const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> },
  { id: "services", label: "Services", icon: <Server size={18} /> },
  { id: "notes", label: "Notes", icon: <StickyNote size={18} /> },
  { id: "settings", label: "Settings", icon: <Settings size={18} /> }
];

function LoginView({ onLogin, message }: { onLogin: () => Promise<void>; message: string | null }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiSend("/api/auth/login", "POST", { username: username || undefined, password });
      await onLogin();
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-shell">
      <div className="login-orb login-orb-a" aria-hidden />
      <div className="login-orb login-orb-b" aria-hidden />
      <form className="login-panel" onSubmit={submit}>
        <div className="brand-lock">
          <span className="brand-mark"><Gauge size={22} /></span>
          <div>
            <h1>Homelab</h1>
            <span>Service dashboard</span>
          </div>
        </div>
        <label>
          Username
          <input
            autoFocus
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="admin"
            autoComplete="username"
            name="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            name="password"
          />
        </label>
        {message ? <p className="form-notice" role="status">{message}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" type="submit" disabled={submitting}>
          {submitting ? <InlineSpinner size={16} /> : <Shield size={16} />} {submitting ? "Unlocking…" : "Unlock"}
        </button>
        <BuildBadge className="login-build-badge" />
      </form>
    </main>
  );
}

function SetupScreen({
  loading,
  error,
  needsAccount,
  needsSetupCode,
  onComplete
}: {
  loading: boolean;
  error: string | null;
  needsAccount: boolean;
  needsSetupCode: boolean;
  onComplete: (username: string | null, password: string | null, setupCode: string | null, withDemo: boolean) => void;
}) {
  const [withDemo, setWithDemo] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (needsAccount) {
      if (!username) {
        setLocalError("Please choose a username.");
        return;
      }
      if (!password) {
        setLocalError("Please set a password.");
        return;
      }
      if (password !== confirm) {
        setLocalError("Passwords do not match.");
        return;
      }
      if (password.length < 12) {
        setLocalError("Password must be at least 12 characters.");
        return;
      }
    }
    if (needsSetupCode && !setupCode.trim()) {
      setLocalError("Enter the one-time setup code.");
      return;
    }

    setLocalError(null);
    onComplete(needsAccount ? username : null, needsAccount ? password : null, needsSetupCode ? setupCode : null, withDemo);
  }

  return (
    <main className="login-shell">
      <div className="login-orb login-orb-a" aria-hidden />
      <div className="login-orb login-orb-b" aria-hidden />
      <form className="setup-panel" onSubmit={submit}>
        <div className="brand-lock">
          <span className="brand-mark"><Gauge size={22} /></span>
          <div>
            <h1>Homelab</h1>
            <span>First-run setup</span>
          </div>
        </div>

        {needsAccount ? (
          <>
            <p className="setup-description">
              Create the admin account for this dashboard.
              {needsSetupCode ? (
                <span id="setup-code-help">
                  {" "}On the Docker host, run <code>docker compose exec dashboard node dist/server/setup-code.js</code>.
                  In local development, check the server logs.
                </span>
              ) : null}
            </p>
            <label>
              Username
              <input
                type="text"
                autoFocus
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="admin"
                name="username"
                autoComplete="username"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 12 characters"
                name="password"
                autoComplete="new-password"
                minLength={12}
              />
            </label>
            <label>
              Confirm password
              <input
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="Repeat password"
                name="confirmPassword"
                autoComplete="new-password"
                minLength={12}
              />
            </label>
            {needsSetupCode ? (
              <label>
                One-time setup code
                <input
                  type="text"
                  value={setupCode}
                  onChange={(event) => setSetupCode(event.target.value.toUpperCase())}
                  name="setupCode"
                  autoComplete="one-time-code"
                  inputMode="text"
                  maxLength={20}
                  aria-describedby="setup-code-help"
                  required
                />
              </label>
            ) : null}
          </>
        ) : null}

        <label className="toggle-row">
          <input
            className="toggle-input"
            type="checkbox"
            checked={withDemo}
            onChange={(event) => setWithDemo(event.target.checked)}
          />
          <span className={`toggle-track ${withDemo ? "is-on" : ""}`} aria-hidden="true">
            <span className="toggle-thumb" />
          </span>
          <span>
            <strong>Load demo data</strong>
            <small>Sample services and health checks for a quick first look</small>
          </span>
        </label>

        {(error ?? localError) ? <p className="form-error">{error ?? localError}</p> : null}

        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? <InlineSpinner size={16} /> : <Gauge size={16} />} {loading ? "Starting…" : "Get started"}
        </button>
      </form>
    </main>
  );
}

function deriveAppData(dashboard: DashboardDto): AppData {
  const resources = [
    ...dashboard.groups.flatMap((group) => group.resources),
    ...dashboard.ungroupedResources
  ];
  const checks = resources.flatMap((resource) =>
    (resource.healthChecks ?? []).map((check) => ({ ...check, resource }))
  );

  return {
    dashboard,
    resources,
    groups: dashboard.groups,
    checks
  };
}

function applyLocalOrder(current: AppData, orderedIds: string[]): AppData {
  const orderIndex = new Map(orderedIds.map((id, index) => [id, index]));

  function sortList(list: DashboardResource[]): DashboardResource[] {
    if (!list.some((resource) => orderIndex.has(resource.id))) {
      return list;
    }
    return [...list].sort(
      (left, right) => (orderIndex.get(left.id) ?? 0) - (orderIndex.get(right.id) ?? 0)
    );
  }

  const dashboard = {
    ...current.dashboard,
    groups: current.dashboard.groups.map((group) => ({ ...group, resources: sortList(group.resources) })),
    ungroupedResources: sortList(current.dashboard.ungroupedResources)
  };

  return deriveAppData(dashboard);
}

export function App({ checkSession }: { checkSession: typeof requestSession }) {
  const storageUnavailable = useStorageUnavailable();
  const timesheetDrafts = useTimesheetDraftState();
  const deviceFavorites = useDeviceFavorites();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [view, setView] = useState<AppView>("dashboard");
  const [mode, setMode] = useState<DashboardMode>(() => preferences.getItem(DASHBOARD_MODE_KEY) === "operations" ? "operations" : "launchpad");
  const viewRef = useRef(view); viewRef.current = view;
  const modeRef = useRef(mode); modeRef.current = mode;
  const sessionGenerationRef = useRef(0);
  const authenticatedRef = useRef(false);
  const dataRequestRef = useRef<{ key: string; controller: AbortController; promise: Promise<void> } | null>(null);
  const settingsRequestRef = useRef<{ controller: AbortController; promise: Promise<void> } | null>(null);
  const revisionAbortRef = useRef<AbortController | null>(null);
  const [loadedKind, setLoadedKind] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsUpdatedAt, setSettingsUpdatedAt] = useState<string | null>(null);
  const [data, setData] = useState<AppData>(emptyAppData);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("homepage");
  const [workspace] = useHomepageWorkspace();
  const scrollKey = view === "dashboard" ? (mode === "launchpad" ? workspace : mode)
    : view === "settings" ? `settings-${settingsSection}` : view === "notes" ? `notes-${workspace}` : view;
  const scroll = useViewScroll(authenticated ? scrollKey : null);
  const [hostRequested, setHostRequested] = useState(false);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revisionError, setRevisionError] = useState(false);
  const [systemSettings, setSystemSettings] = useState<SystemSettingsDto>(defaultSystemSettings);
  const cache = useDeviceCache(systemSettings);
  const settingsRevisionRef = useRef<number | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshStale, setRefreshStale] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const dataReadyRef = useRef(false);
  const backgroundRefreshFailuresRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const starting = useRef(false);
  const startupInput = useRef<HTMLInputElement>(null);
  const searchDraft = useRef<SearchDraft | null>(null);
  // Keep the working public field until Home, recovery, login or setup mounts.
  const keepEarlySearch = authenticated === null && !bootstrapError && mode === "launchpad" &&
    Boolean(document.getElementById("early-home"));
  useLayoutEffect(() => {
    if (!keepEarlySearch) document.getElementById("early-home")?.remove();
  }, [keepEarlySearch]);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [username, setUsername] = useState("admin");
  const [authSource, setAuthSource] = useState<"env" | "database">("database");
  const { theme, toggleTheme, sidebarMode, cycleSidebar } = useAppChrome();
  const [openAddServiceForm, setOpenAddServiceForm] = useState(false);
  const [addServiceTemplateId, setAddServiceTemplateId] = useState<string | null>(null);
  const [editServiceId, setEditServiceId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthSubmitting, setReauthSubmitting] = useState(false);
  const reauthPromiseRef = useRef<Promise<void> | null>(null);
  const reauthResolveRef = useRef<(() => void) | null>(null);
  const reauthRejectRef = useRef<((error: Error) => void) | null>(null);
  const reauthFocusRef = useRef<HTMLElement | null>(null);

  const requestReauthentication = useCallback((): Promise<void> => {
    if (reauthPromiseRef.current) return reauthPromiseRef.current;
    reauthFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setReauthPassword("");
    setReauthError(null);
    setReauthOpen(true);
    const promise = new Promise<void>((resolve, reject) => {
      reauthResolveRef.current = resolve;
      reauthRejectRef.current = reject;
    });
    reauthPromiseRef.current = promise;
    return promise;
  }, []);

  const finishReauthentication = useCallback((error?: Error) => {
    if (error) reauthRejectRef.current?.(error);
    else reauthResolveRef.current?.();
    reauthPromiseRef.current = null;
    reauthResolveRef.current = null;
    reauthRejectRef.current = null;
    setReauthOpen(false);
    setReauthPassword("");
    setReauthError(null);
    window.setTimeout(() => reauthFocusRef.current?.focus(), 0);
  }, []);

  async function submitReauthentication(event: FormEvent) {
    event.preventDefault();
    setReauthSubmitting(true);
    setReauthError(null);
    try {
      await apiSend("/api/auth/reauth", "POST", { password: reauthPassword });
      finishReauthentication();
    } catch (reauthFailure) {
      setReauthError(reauthFailure instanceof Error ? reauthFailure.message : "Password confirmation failed");
    } finally {
      setReauthSubmitting(false);
    }
  }

  useEffect(() => {
    setReauthenticationHandler(requestReauthentication);
    return () => {
      setReauthenticationHandler(null);
      reauthRejectRef.current?.(new Error("Password confirmation was cancelled"));
      reauthPromiseRef.current = null;
    };
  }, [requestReauthentication]);


  function recordBackgroundRefreshFailure() {
    setRefreshStale(true);
    backgroundRefreshFailuresRef.current += 1;
    if (backgroundRefreshFailuresRef.current >= 2) {
      setError("Dashboard refresh is failing. Showing the last loaded data.");
    }
  }

  function dataKey() { return viewRef.current === "dashboard" && modeRef.current === "operations" ? "full" : "summary"; }
  async function loadData({ background = false, force = false }: { background?: boolean; force?: boolean } = {}): Promise<void> {
    if (!authenticatedRef.current) return;
    const key = dataKey();
    if (!force && dataRequestRef.current?.key === key) return dataRequestRef.current.promise;
    dataRequestRef.current?.controller.abort();
    const controller = new AbortController();
    const generation = sessionGenerationRef.current;
    const initialLoad = !dataReadyRef.current;
    if (!initialLoad) setRefreshing(true);
    if (!background) setError(null);
    const promise = (async () => {
      try {
        const dashboard = key === "full"
          ? await apiGet<DashboardDto>("/api/dashboard", { signal: controller.signal, prefer: "favorite-bookmarks" })
          : await cache.summary(controller.signal);
        if (controller.signal.aborted || generation !== sessionGenerationRef.current || key !== dataKey()) return;
        setData(deriveAppData(dashboard));
        dataReadyRef.current = true; setDataReady(true); setLoadedKind(key);
        setUpdatedAt(new Date().toISOString());
        backgroundRefreshFailuresRef.current = 0; setError(null); setRefreshStale(false);
      } catch (loadError) {
        if (controller.signal.aborted || generation !== sessionGenerationRef.current || key !== dataKey()) return;
        if (background && !initialLoad) recordBackgroundRefreshFailure();
        else setError(loadError instanceof Error ? loadError.message : "Load failed");
      } finally {
        if (dataRequestRef.current?.controller === controller) {
          dataRequestRef.current = null; setRefreshing(false);
        }
      }
    })();
    dataRequestRef.current = { key, controller, promise };
    return promise;
  }
  async function loadSystemSettings({ preserveDraft = false }: { preserveDraft?: boolean } = {}): Promise<void> {
    if (!authenticatedRef.current) return;
    if (settingsRequestRef.current) return settingsRequestRef.current.promise;
    const controller = new AbortController();
    const generation = sessionGenerationRef.current;
    const promise = (async () => {
      try {
        const settings = await apiGet<SystemSettingsDto>("/api/settings", { signal: controller.signal });
        if (controller.signal.aborted || generation !== sessionGenerationRef.current) return;
        if (preserveDraft && hasUnsavedChanges("settings.system")) return;
        if ((settings.revision ?? 0) < (settingsRevisionRef.current ?? 0)) return;
        settingsRevisionRef.current = settings.revision;
        setSystemSettings(settings); setSettingsError(null); setSettingsUpdatedAt(new Date().toISOString());
      } catch (e) {
        if (!controller.signal.aborted && generation === sessionGenerationRef.current) setSettingsError(e instanceof Error ? e.message : "Settings unavailable");
      } finally { if (settingsRequestRef.current?.controller === controller) settingsRequestRef.current = null; }
    })();
    settingsRequestRef.current = { controller, promise };
    return promise;
  }
  function advanceSettingsRevision(previous: number | undefined, revision: number) {
    if (previous === undefined || settingsRevisionRef.current !== previous || revision <= previous) return;
    settingsRevisionRef.current = revision;
    setSystemSettings(current => ({ ...current, revision }));
  }

  function clearPrivateData() {
    searchDraft.current = null;
    setActionError(null); setRevisionError(false); setInspectId(null); setHostRequested(false);
    setOpenAddServiceForm(false); setEditServiceId(null); setAddServiceTemplateId(null);
    authenticatedRef.current = false;
    sessionGenerationRef.current += 1;
    dataRequestRef.current?.controller.abort(); dataRequestRef.current = null;
    settingsRequestRef.current?.controller.abort(); settingsRequestRef.current = null;
    revisionAbortRef.current?.abort(); revisionAbortRef.current = null;
    if (reauthPromiseRef.current) finishReauthentication(new Error("Sign in again to continue."));
    clearHomepageCache(); clearHomeModuleCache();
    deviceFavorites.clear();
    void cache.clear();
    timesheetDrafts.setDraft(null);
    settingsRevisionRef.current = undefined;
    setSystemSettings(defaultSystemSettings); setSettingsError(null); setSettingsUpdatedAt(null);
    setData(emptyAppData); dataReadyRef.current = false; setDataReady(false); setLoadedKind(null); setUpdatedAt(null);
    backgroundRefreshFailuresRef.current = 0;
    setRefreshing(false); setRefreshStale(false); setError(null);
  }

  async function checkAuth() {
    const generation = sessionGenerationRef.current;
    const { favoritesId, savedId, me, status } = await checkSession();
    if (generation !== sessionGenerationRef.current) return;
    if (savedId && me.authenticated && me.deviceCache && !status.firstRun && !status.needsAccount) {
      const config = await cache.resume(savedId, me.deviceCache, () => generation === sessionGenerationRef.current);
      if (generation !== sessionGenerationRef.current) return;
      if (config) {
        settingsRevisionRef.current = config.revision;
        setSystemSettings(config);
        setSettingsUpdatedAt(new Date().toISOString());
      }
    } else if (savedId && me.authenticated && (status.firstRun || status.needsAccount)) void cache.clear();
    const input = startupInput.current;
    if (input && me.authenticated && !status.firstRun && !status.needsAccount && modeRef.current === "launchpad") {
      searchDraft.current = captureSearch(input);
    }
    authenticatedRef.current = me.authenticated;
    setAuthenticated(me.authenticated);
    if (me.username) setUsername(me.username);
    if (me.authSource) setAuthSource(me.authSource);
    setSetupStatus(status);
    if (!me.authenticated) {
      settingsRevisionRef.current = undefined;
      if (favoritesId) deviceFavorites.clear();
    } else if (favoritesId && me.deviceFavorites && !status.firstRun && !status.needsAccount) {
      void deviceFavorites.unlock(favoritesId, me.deviceFavorites).catch(() => {});
    }
  }

  async function completeSetup(usernameInput: string | null, password: string | null, setupCode: string | null, withDemo: boolean) {
    setSetupLoading(true);
    setSetupError(null);

    try {
      await apiSend("/api/setup", "POST", {
        username: usernameInput ?? undefined,
        password: password ?? undefined,
        setupCode: setupCode ?? undefined,
        seedDemo: withDemo
      });
      setSetupStatus(null);
    } catch (setupError) {
      setSetupError(setupError instanceof Error ? setupError.message : "Setup failed");
      setSetupLoading(false);
      return;
    }

    if (password) {
      try {
        await apiSend("/api/auth/login", "POST", {
          username: usernameInput ?? undefined,
          password
        });
      } catch {
        // continue; checkAuth below handles this path if login fails
      }
    }

    await startDashboard();
    setSetupLoading(false);
  }

  async function startDashboard() {
    if (starting.current) return;
    starting.current = true;
    try { await checkAuth(); setBootstrapError(null); }
    catch {
      setAuthenticated(null);
      setBootstrapError("Connect to your home network or VPN to load your dashboard.");
    } finally { starting.current = false; }
  }
  useLayoutEffect(() => { void startDashboard(); }, []);
  useEffect(() => {
    if (!bootstrapError) return;
    const reconnect = () => { if (!document.hidden && navigator.onLine) void startDashboard(); };
    const initialOffline = !navigator.onLine;
    // A LAN server can recover without an 'online' event. Keep the unlocked
    // view mounted while checking, and never retry a rejected session.
    const timer = cacheId() ? window.setInterval(reconnect, 20_000)
      : initialOffline ? window.setInterval(() => {
          if (!document.hidden && navigator.onLine) { window.clearInterval(timer); reconnect(); }
        }, 1500) : undefined;
    window.addEventListener("online", reconnect);
    window.addEventListener("focus", reconnect);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("focus", reconnect);
    };
  }, [bootstrapError]);

  useEffect(() => {
    function onSessionExpired() {
      clearPrivateData();
      setAuthenticated(false);
      setSessionMessage("Your session expired or was invalidated. Sign in again to continue.");
      setPaletteOpen(false);
    }
    window.addEventListener("homelab:session-expired", onSessionExpired);
    return () => {
      window.removeEventListener("homelab:session-expired", onSessionExpired);
    };
  }, []);

  useEffect(() => { preferences.setItem(DASHBOARD_MODE_KEY, mode); }, [mode]);
  const dashboardKind = dataKey();
  useEffect(() => {
    if (!authenticated) return;
    dataRequestRef.current?.controller.abort(); dataRequestRef.current = null;
    if (dashboardKind === "full") void loadOperations().catch(() => {});
    void loadData();
    if (settingsRevisionRef.current === undefined) void loadSystemSettings();
    return () => { dataRequestRef.current?.controller.abort(); dataRequestRef.current = null; };
  }, [authenticated, dashboardKind]);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    const generation = sessionGenerationRef.current;
    async function checkRevision() {
      if (document.hidden || revisionAbortRef.current || !active) return false;
      const controller = new AbortController();
      revisionAbortRef.current = controller;
      try {
        const current = await apiGet<{ revision: number }>("/api/config/revision", { signal: controller.signal });
        if (!active || generation !== sessionGenerationRef.current || controller.signal.aborted) return false;
        setRevisionError(false);
        // Each read has its own deadline and in-flight request. A stalled widget cannot hold up health.
        if ((getHomepageRevision() ?? -1) < current.revision) void refreshHomepage();
        if ((settingsRevisionRef.current ?? -1) < current.revision && !hasUnsavedChanges("settings")) void loadSystemSettings({ preserveDraft: true });
        return true;
      } catch {
        if (active && !controller.signal.aborted) setRevisionError(true);
        return false;
      } finally {
        if (revisionAbortRef.current === controller) revisionAbortRef.current = null;
      }
    }
    const health = async () => {
      await loadData({ background: true });
      return dataReadyRef.current && backgroundRefreshFailuresRef.current === 0;
    };
    const trigger = () => {
      if (document.hidden || !active) return;
      void health();
      void checkRevision();
    };
    const stopHealth = onResume(health);
    const stopRevision = onResume(checkRevision);
    const timer = setInterval(trigger, 30_000);
    const onChanged = (event: Event) => {
      const detail = (event as CustomEvent<HomepageChangedDetail>).detail;
      if (detail?.source === "local") {
        advanceSettingsRevision(detail.previousRevision, detail.revision);
        if (detail.bookmarksChanged && dataKey() === "full") void loadData({ background: true, force: true });
      } else trigger();
    };
    window.addEventListener("homepage:changed", onChanged);
    return () => {
      active = false; clearInterval(timer); revisionAbortRef.current?.abort();
      stopHealth(); stopRevision();
      window.removeEventListener("homepage:changed", onChanged);
    };
  }, [authenticated]);

  const offlineCount = useMemo(
    () => data.resources.filter((resource) => resource.purpose !== "bookmark" && statusFor(resource) === "offline").length,
    [data.resources]
  );

  useEffect(() => {
    document.title = offlineCount > 0 ? `(${offlineCount} down) Homelab` : "Homelab Dashboard";
  }, [offlineCount]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }

      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT";
      if (typing || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key.toLowerCase() === "r") {
        void loadData();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function logout() {
    if (!confirmDiscard()) return;
    try {
      await apiSend("/api/auth/logout", "POST");
      clearPrivateData();
      setAuthenticated(false);
      setSessionMessage("You have been signed out on all browsers.");
    } catch (logoutError) {
      setActionError(logoutError instanceof Error ? logoutError.message : "Logout failed");
    }
  }

  async function changeService(path: string, method: "PATCH" | "POST", body: object) {
    const generation = sessionGenerationRef.current;
    const { previousRevision, revision } = await apiSend<{ previousRevision?: number; revision?: number }>(
      path, method, body, { Prefer: "return=minimal" }
    );
    if (generation !== sessionGenerationRef.current || !authenticatedRef.current) return;
    if (previousRevision !== undefined && revision !== undefined && Number.isSafeInteger(revision) && revision > previousRevision &&
        previousRevision === getHomepageRevision() && previousRevision === settingsRevisionRef.current) {
      advanceHomepageRevision(previousRevision, revision);
      advanceSettingsRevision(previousRevision, revision);
      await afterWrite();
    } else {
      // Older servers, bookmark reorders and concurrent changes need fresh snapshots.
      await afterServiceWrite();
    }
  }

  async function patchResource(id: string, body: Record<string, unknown>) {
    if (typeof body.favorite === "boolean") {
      setData((current) => {
        const isFavorite = body.favorite as boolean;
        const dashboard = {
          ...current.dashboard,
          groups: current.dashboard.groups.map((group) => ({
            ...group,
            resources: group.resources.map((resource) =>
              resource.id === id ? { ...resource, favorite: isFavorite } : resource
            )
          })),
          ungroupedResources: current.dashboard.ungroupedResources.map((resource) =>
            resource.id === id ? { ...resource, favorite: isFavorite } : resource
          )
        };

        return deriveAppData(dashboard);
      });
    }

    try {
      await changeService(`/api/resources/${id}`, "PATCH", body);
    } catch (patchError) {
      await loadData({ force: true });
      setActionError(patchError instanceof Error ? patchError.message : "Service update failed");
    }
  }

  async function patchGroup(id: string, body: Record<string, unknown>) {
    try {
      await changeService(`/api/groups/${id}`, "PATCH", body);
    } catch (patchError) {
      setActionError(patchError instanceof Error ? patchError.message : "Group update failed");
    }
  }

  async function reorderResources(orderedIds: string[]) {
    setData((current) => applyLocalOrder(current, orderedIds));
    try {
      await changeService("/api/resources/reorder", "POST", { ids: orderedIds });
    } catch (reorderError) {
      await loadData({ force: true });
      setActionError(reorderError instanceof Error ? reorderError.message : "Reorder failed");
    }
  }

  async function patchSystemSettings(next: Partial<SystemSettingsDto>) {
    settingsRequestRef.current?.controller.abort(); settingsRequestRef.current = null;
    const generation = sessionGenerationRef.current;
    const previousRevision = settingsRevisionRef.current;
    const saved = await apiSend<SystemSettingsDto>("/api/settings", "PATCH", {
      ...next, revision: settingsRevisionRef.current ?? systemSettings.revision,
    });
    if (generation !== sessionGenerationRef.current) return;
    settingsRevisionRef.current = saved.revision;
    advanceHomepageRevision(previousRevision, saved.revision);
    setSystemSettings(saved); setSettingsError(null); setSettingsUpdatedAt(new Date().toISOString());
  }

  function navigate(target: AppView, section: SettingsSection = "homepage") {
    if (view === "settings" && (target !== view || section !== settingsSection) && !confirmDiscard("settings")) return false;
    if (view === "dashboard" && target !== view && !confirmDiscard("prompt")) return false;
    if (target === "settings") setSettingsSection(section);
    setHostRequested(false);
    setView(target);
    return true;
  }
  function openServicesForCreate() {
    if (view === "settings" && settingsSection === "services" && !confirmDiscard("settings")) return;
    if (!navigate("settings", "services")) return;
    setOpenAddServiceForm(true);
    setAddServiceTemplateId(null);
  }
  function openServicesForTemplate(templateId: string) {
    if (!navigate("settings", "services")) return;
    setOpenAddServiceForm(false);
    setAddServiceTemplateId(templateId);
  }
  function openSettings(section: SettingsSection = "integrations") {
    navigate("settings", section);
  }
  function openServicesForEdit(resource: DashboardResource) {
    if (navigate("settings", "services")) setEditServiceId(resource.id);
  }
  function afterWrite() { return loadData({ force: true }); }
  async function afterServiceWrite() {
    if (!authenticatedRef.current) return;
    // A concurrent device may also have written to the shared revision. Only
    // fresh snapshots can advance both editors without masking that change.
    settingsRequestRef.current?.controller.abort();
    settingsRequestRef.current = null;
    await Promise.all([refreshAfterServiceWrite(), loadSystemSettings({ preserveDraft: true }), afterWrite()]);
  }

  async function runResourceHealthCheck(resource: DashboardResource) {
    if (resource.monitoringMode !== "auto") {
      throw new Error("Set this service to automatic monitoring before running checks.");
    }

    await apiSend(`/api/resources/${resource.id}/run`, "POST");
    await afterWrite();
  }

  function openResource(resource: Pick<DashboardResource, "name" | "url">) {
    if (!resource.url) return;
    try {
      const target = new URL(resource.url, window.location.origin);
      if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error("Unsafe service URL");
      window.open(target.toString(), "_blank", "noopener,noreferrer");
    } catch {
      setActionError(`The URL for ${resource.name} is not a safe HTTP/HTTPS address.`);
    }
  }

  const paletteCommands: PaletteCommand[] = [
    { id: "nav-dashboard", label: "Go to Dashboard", run: () => navigate("dashboard") },
    { id: "nav-services", label: "Go to Services", run: () => navigate("services") },
    { id: "nav-notes", label: "Go to Notes", run: () => navigate("notes") },
    { id: "nav-admin", label: "Go to Settings", run: () => navigate("settings") },
    { id: "add-service", label: "Add a service", run: openServicesForCreate },
    { id: "add-host-monitor", label: "Add a host monitor", run: () => { if (navigate("settings", "integrations")) setHostRequested(true); } },
    { id: "refresh", label: "Refresh data", hint: "R", run: () => void loadData() },
    {
      id: "theme",
      label: `Switch to ${theme === "dark" ? "light" : "dark"} mode`,
      run: toggleTheme
    },
  ];

  if (keepEarlySearch) return null;
  if (authenticated === null || setupStatus === null) {
    return <main className={`browser-home loading-screen startup-home sidebar-${sidebarMode}`}>
      <h1>Homelab Dashboard</h1>
      {mode === "launchpad" && <GoogleSearch startup={startupInput} />}
      {bootstrapError ? <OfflineDashboard retry={startDashboard} message={bootstrapError} /> : <p role="status">Loading</p>}
    </main>;
  }

  if (setupStatus.needsAccount) {
    return (
      <SetupScreen
        loading={setupLoading}
        error={setupError}
        needsAccount
        needsSetupCode={setupStatus.needsSetupCode}
        onComplete={completeSetup}
      />
    );
  }

  if (!authenticated) {
    return <LoginView message={sessionMessage} onLogin={() => {
      setSessionMessage(null);
      return startDashboard();
    }} />;
  }

  if (setupStatus.firstRun) {
    return (
      <SetupScreen
        loading={setupLoading}
        error={setupError}
        needsAccount={false}
        needsSetupCode={false}
        onComplete={completeSetup}
      />
    );
  }


  return (
    <DeviceContext.Provider value={cache.session}>
    <StartupSearch.Provider value={searchDraft}>
    <NoteDraftProvider><TimesheetDraftProvider value={timesheetDrafts}><div className={`app-shell pro-shell bookmark-shell sidebar-${sidebarMode}`}>
      <AppSidebar
        navItems={navItems}
        view={view}
        onNavigate={target => navigate(target)}
        sidebarMode={sidebarMode}
        onCycleSidebar={cycleSidebar}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenPalette={() => setPaletteOpen(true)}
        onManageBookmarks={() => openSettings("bookmarks")}
        onLogout={() => void logout()}
      />

      <div className="content-shell">
        <div className="app-build-bar">
          {!settingsUpdatedAt && !settingsError ? <span className="loading-strip" role="status">Loading settings…</span>
            : refreshing ? <span className="loading-strip" role="status"><InlineSpinner size={12} /> Refreshing</span>
            : <span>Homelab Dashboard</span>}
          <BuildBadge showBuild />
        </div>
        <div className="workspace-scroll" ref={scroll}>
          {actionError && <div className="app-error" role="alert">{actionError} <button onClick={() => setActionError(null)}>Dismiss</button></div>}
          {revisionError && <div className="hp-notice" role="status">Could not check for saved changes. <button onClick={() => window.dispatchEvent(new Event("homepage:changed"))}>Check again</button></div>}
          {cache.warning && <div role="status" className="hp-notice">{cache.warning}</div>}
          {storageUnavailable && <div role="status" className="hp-notice">Browser storage is unavailable. Display preferences apply to this tab only.</div>}
          {error ? <div className="app-error" role="status">{error}{updatedAt ? ` Last loaded ${new Date(updatedAt).toLocaleTimeString()}.` : ""} <button onClick={() => void loadData()}>Retry</button></div> : null}
          {settingsError && <div className="app-error" role="status">{settingsError}{settingsUpdatedAt ? ` Last loaded ${new Date(settingsUpdatedAt).toLocaleTimeString()}.` : ""} <button onClick={() => { if (confirmDiscard("settings")) void loadSystemSettings(); }}>Retry settings</button></div>}
          {refreshStale && !error && <div className="hp-notice" role="status">Background refresh failed. Showing cached data{updatedAt ? ` from ${new Date(updatedAt).toLocaleTimeString()}` : ""}.</div>}

          {view === "dashboard" && (mode === "launchpad" ? <HomeDashboard
              data={data}
              cachePreview={cache.preview}
              deviceFavorites={deviceFavorites.favorites}
              servicesFailed={Boolean(error && !dataReady)}
              settingsStatus={settingsUpdatedAt ? "ready" : settingsError ? "unavailable" : "loading"}
              onBrowseServices={() => navigate("services")}
              inspectId={inspectId}
              onInspected={() => setInspectId(null)}
              username={username}
              systemSettings={systemSettings}
              onRefresh={loadData}
              onPatchResource={patchResource}
              onRunCheck={runResourceHealthCheck}
              onPatchGroup={patchGroup}
              onOpenServices={openServicesForCreate}
              onAddServiceTemplate={openServicesForTemplate}
              onOpenSettings={openSettings}
              onEditService={openServicesForEdit}
              onReorder={reorderResources}
              ready={dataReady}
              mode={mode}
              onModeChange={setMode}
            /> : loadedKind === "full" ? <LazyView fallback={<section className="hp-card"><p role="status">Loading operations view…</p><DashboardModeSwitch mode={mode} onChange={setMode} /></section>}><DashboardConsole
              data={data}
              username={username}
              systemSettings={systemSettings}
              onRefresh={loadData}
              onPatchResource={patchResource}
              onRunCheck={runResourceHealthCheck}
              onPatchGroup={patchGroup}
              onOpenServices={openServicesForCreate}
              onAddServiceTemplate={openServicesForTemplate}
              onOpenSettings={openSettings}
              onEditService={openServicesForEdit}
              onReorder={reorderResources}
              ready={dataReady}
              mode={mode}
              onModeChange={setMode}
            /></LazyView> : <section className="hp-card">{!error && <p role="status">Loading operations…</p>}<DashboardModeSwitch mode={mode} onChange={setMode} /></section>)}

          {view === "services" && (dataReady ? <ServiceLauncher data={data} onManage={() => openSettings("services")} /> : !error && <p role="status">Loading services…</p>)}
          {view === "notes" && <NotesPage />}
          {view === "settings" && <LazyView><SettingsHub section={settingsSection} onSection={section => navigate("settings", section)}
            cache={cache} refreshCache={() => {
              const home = getHomepageRevision();
              const settings = settingsRevisionRef.current;
              const revision = Math.max(cache.requiredRevision(), home ?? -1, settings ?? -1);
              if (home === undefined || home < revision) void refreshHomepage();
              if (settings === undefined || settings < revision) void loadSystemSettings({ preserveDraft: true });
              void loadData({ force: true });
            }}
            deviceFavoritesEnabled={deviceFavorites.enabled} onDeviceFavoritesChange={deviceFavorites.setEnabled}
            onRestored={async () => {
              settingsRequestRef.current?.controller.abort(); settingsRequestRef.current = null;
              await Promise.all([afterWrite(), loadSystemSettings()]);
            }}
            services={
            dataReady ? <ServicesView
              data={data}
              onRefresh={afterServiceWrite}
              autoPingIntervalSeconds={systemSettings.autoPingIntervalSeconds}
              openAddServiceForm={openAddServiceForm}
              onOpenAddServiceFormHandled={() => setOpenAddServiceForm(false)}
              addServiceTemplateId={addServiceTemplateId}
              onAddServiceTemplateHandled={() => setAddServiceTemplateId(null)}
              editServiceId={editServiceId}
              onEditServiceHandled={() => setEditServiceId(null)}
            /> : !error && <p role="status">Loading services…</p>} system={
            settingsRevisionRef.current !== undefined ? <SettingsView
              username={username}
              authSource={authSource}
              resources={data.resources}
              onRefresh={afterWrite}
              hostRequested={hostRequested}
              onHostHandled={() => setHostRequested(false)}
              systemSettings={systemSettings}
              onSaveSettings={patchSystemSettings}
              onReloadSettings={loadSystemSettings}
            /> : !settingsError && <p role="status">Loading settings…</p>} /></LazyView>}
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        resources={data.resources}
        serviceStatus={dataReady ? "ready" : error ? "unavailable" : "loading"}
        commands={paletteCommands}
        onLaunch={(resource) => {
          if (resource.url) {
            openResource(resource);
          } else if (navigate("dashboard")) {
            setMode("launchpad"); setInspectId(resource.id);
          }
        }}
      />

      {reauthOpen ? (
        <ModalSurface ariaLabel="Confirm it’s you" backdropClassName="reauth-backdrop" className="reauth-dialog hp-reauth"
          onClose={() => { if (!reauthSubmitting) finishReauthentication(new Error("Password confirmation was cancelled")); }}>
            <form onSubmit={submitReauthentication}>
              <span className="brand-mark"><Shield size={20} /></span>
              <h2 id="reauth-title">Confirm it’s you</h2>
              <p id="reauth-description">
                Enter the administrator password to approve this sensitive change. Approval lasts five minutes.
              </p>
              <label>
                Administrator password
                <input
                  autoFocus
                  type="password"
                  autoComplete="current-password"
                  value={reauthPassword}
                  onChange={(event) => setReauthPassword(event.target.value)}
                  required
                />
              </label>
              {reauthError ? <p className="form-error" role="alert">{reauthError}</p> : null}
              <div className="reauth-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={reauthSubmitting}
                  onClick={() => finishReauthentication(new Error("Password confirmation was cancelled"))}
                >
                  Cancel
                </button>
                <button className="primary-button" type="submit" disabled={reauthSubmitting}>
                  {reauthSubmitting ? <InlineSpinner size={15} /> : <Shield size={15} />}
                  {reauthSubmitting ? " Confirming…" : " Confirm"}
                </button>
              </div>
            </form>
        </ModalSurface>
      ) : null}
      <ReloadProtection />
    </div></TimesheetDraftProvider></NoteDraftProvider>
    </StartupSearch.Provider>
    </DeviceContext.Provider>
  );
}
