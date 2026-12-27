import { getDeviceFavoritesId, type DeviceFavoritesAccess } from "./features/homepage/useDeviceFavorites";
import { cacheId, removeDeviceCache, type CacheAccess } from "./lib/deviceCache";
import { apiGet, ApiResponseError } from "./lib/api";

export type SetupStatus = { firstRun: boolean; needsAccount: boolean; needsSetupCode: boolean };
type Session = {
  authenticated: boolean;
  username?: string;
  authSource?: "env" | "database";
  deviceFavorites?: DeviceFavoritesAccess;
  deviceCache?: CacheAccess;
};

export async function requestSession() {
  const favoritesId = getDeviceFavoritesId();
  const savedId = cacheId();
  const query = new URLSearchParams();
  if (favoritesId) query.set("deviceFavorites", "1");
  if (savedId) query.set("deviceCache", "1");
  const signal = AbortSignal.timeout?.(12_000);
  const forget = () => {
    if (savedId && savedId === cacheId()) void removeDeviceCache().catch(() => {});
  };
  const [me, status] = await Promise.all([
    apiGet<Session>("/api/auth/me" + (query.size ? "?" + query : ""), { signal }).then(result => {
      // An explicit rejection wins even if the setup read fails.
      if (typeof result?.authenticated !== "boolean") throw new Error("Invalid session response.");
      if (!result.authenticated) forget();
      else if (result.deviceCache !== undefined) {
        const access = result.deviceCache;
        if (!access || !Number.isSafeInteger(access.revision) || access.revision < 0 ||
            !Number.isSafeInteger(access.expiresAt) || access.expiresAt <= 0 ||
            typeof access.key !== "string" || atob(access.key).length !== 32) {
          throw new Error("Invalid device session response.");
        }
      }
      return result;
    }, error => {
      if (error instanceof ApiResponseError && [401, 403].includes(error.status)) forget();
      throw error;
    }),
    apiGet<SetupStatus>("/api/setup/status", { signal })
  ]);
  if (typeof status?.firstRun !== "boolean" || typeof status.needsAccount !== "boolean" ||
      typeof status.needsSetupCode !== "boolean") throw new Error("Invalid setup response.");
  return { favoritesId, savedId, me, status };
}

// Overlap the first two reads with React startup. The result belongs only
// to this mount and must never be reused by a login, setup or retry.
export function beginStartup() {
  let first: ReturnType<typeof requestSession> | undefined = requestSession();
  // An offline rejection may precede mounting. Keep the original rejection
  // for the normal recovery screen when App claims the request.
  void first.catch(() => {});
  return () => {
    const pending = first;
    first = undefined;
    return pending ?? requestSession();
  };
}
