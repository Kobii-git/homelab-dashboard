import type {
  DailyBriefingDto,
  DashboardGroupDto,
  DashboardResource,
  HealthTick,
  AiBriefingDto,
  AiRuntimeDto,
  ApiWidgetDto,
  ApiWidgetSuggestionDto,
  ApiWidgetTemplateDto,
  DashboardUtilitiesConfigDto,
  DashboardUtilitiesSummaryDto,
  DashboardHomeConfigDto,
  DashboardHomeSummaryDto,
  HostMetricSampleDto,
  HostMonitorDto,
  IntegrationSourceDto,
  WeatherLocationDto
} from "../../shared/types";

export type HealthCheckDto = {
  id: string;
  resourceId: string;
  type: "http" | "tcp" | "ping" | "ssl";
  target: string;
  intervalSeconds: number;
  timeoutMs: number;
  enabled: boolean;
  managed: boolean;
  primary: boolean;
  latestStatus: "unknown" | "online" | "offline";
  latestLatencyMs: number | null;
  latestCheckedAt: string | null;
  latestError: string | null;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  failureThreshold: number;
  successThreshold: number;
  lastTransitionAt: string | null;
  resource?: DashboardResource;
  results?: HealthTick[];
};

export type DashboardDto = {
  groups: DashboardGroupDto[];
  ungroupedResources: DashboardResource[];
  hostMonitors: HostMonitorDto[];
  integrations: IntegrationSourceDto[];
  apiWidgets: ApiWidgetDto[];
  aiBriefing?: AiBriefingDto | null;
  dailyBriefing: DailyBriefingDto;
  layout: Record<string, unknown>;
};

export type SystemSettingsDto = {
  revision?: number;
  autoPingIntervalSeconds: number;
  dashboardUtilities: DashboardUtilitiesConfigDto;
  dashboardHome: DashboardHomeConfigDto;
};

export type RuntimeStatusDto = {
  build: {
    version: string;
    gitSha: string;
    buildTime: string | null;
  };
  process: {
    nodeEnv: string;
    nodeVersion: string;
    platform: string;
    arch: string;
    host: string;
    port: number;
    uptimeSeconds: number;
    startedAt: string;
  };
  auth: {
    source: "env" | "database";
    cookieSecure: boolean;
    sessionMaxAgeHours: number;
  };
  security: {
    appOrigin: string | null;
    publicStatusMode: "disabled" | "aggregate" | "services";
    trustedProxyConfigured: boolean;
    outboundPolicy: {
      enforced: boolean;
      allowInsecureIntegrations: boolean;
    };
    readinessWarnings: string[];
  };
  database: {
    ok: boolean;
    url: string;
    counts: {
      groups: number;
      resources: number;
      healthChecks: number;
      healthResults: number;
      hostMonitors: number;
      hostMetricSamples: number;
      integrationSources: number;
      integrationSamples: number;
      apiWidgets: number;
      apiWidgetSamples: number;
    };
  };
  integrations: {
    opnsense: {
      enabled: boolean;
      configured: boolean;
      name: string;
      baseUrl: string | null;
      tlsVerify: boolean;
      pollIntervalSeconds: number;
    };
    truenas: {
      enabled: boolean;
      configured: boolean;
      name: string;
      baseUrl: string | null;
      poolName: string | null;
      datasetName: string | null;
      tlsVerify: boolean;
      pollIntervalSeconds: number;
    };
    personalContext: {
      googleConfigured: boolean;
      todoistConfigured: boolean;
      tmdbConfigured: boolean;
    };
  };
  ai: AiRuntimeDto;
  schedulers: {
    health: SchedulerRuntimeDto;
    metrics: SchedulerRuntimeDto;
    integrations: SchedulerRuntimeDto;
    truenas: SchedulerRuntimeDto;
    apiWidgets: SchedulerRuntimeDto;
    ai: SchedulerRuntimeDto;
  };
};

export type SchedulerRuntimeDto = {
  enabled: boolean;
  running: boolean;
  intervalMs: number;
  lastTickAt: string | null;
  lastCompletedAt: string | null;
  lastError: string | null;
  lastDueCount: number | null;
  lastDurationMs: number | null;
  skippedTickAt: string | null;
};

export type {
  ApiWidgetDto,
  ApiWidgetSuggestionDto,
  ApiWidgetTemplateDto,
  AiBriefingDto,
  AiRuntimeDto,
  DashboardGroupDto,
  DashboardResource,
  DashboardUtilitiesConfigDto,
  DashboardUtilitiesSummaryDto,
  DashboardHomeConfigDto,
  DashboardHomeSummaryDto,
  DailyBriefingDto,
  HostMetricSampleDto,
  HostMonitorDto,
  IntegrationSourceDto,
  WeatherLocationDto
};


type ApiErrorBody = {
  error?: string;
  code?: string;
  details?: Array<{ path?: string; message?: string }>;
};

export class ApiResponseError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
  }
}

let reauthenticationHandler: (() => Promise<void>) | null = null;

export function setReauthenticationHandler(handler: (() => Promise<void>) | null): void {
  reauthenticationHandler = handler;
}

export function getApiError(error: unknown): string {
  return error instanceof Error ? error.message : "Request failed";
}

async function parseResponse<T>(response: Response, path: string, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const text = await response.text();
  signal?.throwIfAborted();
  let data: ApiErrorBody = {};

  if (text) {
    try {
      data = JSON.parse(text) as ApiErrorBody;
    } catch {
      data = { error: text || "Request failed" };
    }
  }

  if (!response.ok) {
    const details = data.details?.length
      ? `: ${data.details.map((item) => (item.path ? `${item.path} — ${item.message}` : item.message)).join("; ")}`
      : "";
    const message = `${data.error ?? "Request failed"}${details}`;
    if (data.code === "REAUTH_REQUIRED") {
      // The mutation wrapper opens the accessible password dialog and retries once.
    } else if (response.status === 401 && path !== "/api/auth/login" && path !== "/api/auth/reauth") {
      window.dispatchEvent(new CustomEvent("homelab:session-expired"));
    }
    throw new ApiResponseError(message, response.status, data.code);
  }

  return data as T;
}

export async function apiGet<T>(path: string, options?: { signal?: AbortSignal; prefer?: string }): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(options?.signal?.reason);
  if (options?.signal?.aborted) abort();
  else options?.signal?.addEventListener("abort", abort, { once: true });
  const deadline = setTimeout(() => controller.abort(new Error("The request timed out. Please try again.")), 15_000);
  try {
    const response = await fetch(path, {
      credentials: "include", signal: controller.signal,
      headers: options?.prefer ? { Prefer: options.prefer } : undefined
    });
    return await parseResponse<T>(response, path, controller.signal);
  } finally {
    clearTimeout(deadline);
    options?.signal?.removeEventListener("abort", abort);
  }
}

export async function apiSend<T>(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
  headers?: Record<string, string>
): Promise<T> {
  const send = async (): Promise<T> => {
    const response = await fetch(path, {
      method,
      credentials: "include",
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
    return parseResponse<T>(response, path);
  };

  try {
    return await send();
  } catch (error) {
    if (
      error instanceof ApiResponseError &&
      error.code === "REAUTH_REQUIRED" &&
      path !== "/api/auth/reauth" &&
      reauthenticationHandler
    ) {
      await reauthenticationHandler();
      return send();
    }
    throw error;
  }
}

export function emptyToNull(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text.length > 0 ? text : null;
}
