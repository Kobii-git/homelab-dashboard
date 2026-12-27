import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HomepageSnapshot } from "../src/shared/homepage";
import { advanceHomepageRevision, clearHomepageCache, getHomepageRevision, refreshHomepage } from "../src/client/features/homepage/useHomepage";
import { cachedHomeModule, clearHomeModuleCache, loadHomeModule } from "../src/client/lib/homeModuleCache";
import { apiGet } from "../src/client/lib/api";

vi.mock("../src/client/lib/api", () => ({ apiGet: vi.fn(), apiSend: vi.fn() }));
const get = vi.mocked(apiGet);
const snapshot = (revision: number) => ({ revision, data: {}, bookmarks: [], assets: [] }) as unknown as HomepageSnapshot;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => { clearHomepageCache(); clearHomeModuleCache(); get.mockReset(); });

describe("private memory cache coordination", () => {
  it("deduplicates snapshot requests and ignores obsolete replies after session clearing", async () => {
    const old = deferred<HomepageSnapshot>();
    get.mockReturnValueOnce(old.promise);
    const first = refreshHomepage();
    expect(refreshHomepage()).toBe(first);
    expect(get).toHaveBeenCalledTimes(1);
    clearHomepageCache();
    get.mockResolvedValueOnce(snapshot(4));
    await refreshHomepage();
    old.resolve(snapshot(9));
    await first;
    expect(getHomepageRevision()).toBe(4);
    expect(get.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it("preserves useful snapshots after failures and advances only a matching local revision", async () => {
    get.mockResolvedValueOnce(snapshot(3));
    await refreshHomepage();
    advanceHomepageRevision(2, 4);
    expect(getHomepageRevision()).toBe(3);
    advanceHomepageRevision(3, 4);
    expect(getHomepageRevision()).toBe(4);
    get.mockResolvedValueOnce(snapshot(2));
    await refreshHomepage();
    expect(getHomepageRevision()).toBe(4);
    get.mockRejectedValueOnce(new Error("Temporary network failure"));
    await refreshHomepage();
    expect(getHomepageRevision()).toBe(4);
  });

  it("shares module reads, reuses fresh values, and retains values after refresh errors", async () => {
    const pending = deferred<{ value: number }>();
    get.mockReturnValueOnce(pending.promise);
    const first = loadHomeModule("context:fixture", "/api/home/summary");
    expect(loadHomeModule("context:fixture", "/api/home/summary", true)).toBe(first);
    pending.resolve({ value: 1 });
    await first;
    await expect(loadHomeModule("context:fixture", "/api/home/summary")).resolves.toEqual({ value: 1 });
    expect(get).toHaveBeenCalledTimes(1);
    get.mockRejectedValueOnce(new Error("Temporary network failure"));
    await expect(loadHomeModule("context:fixture", "/api/home/summary", true)).rejects.toThrow("Temporary network failure");
    expect(cachedHomeModule("context:fixture")).toEqual({ value: 1 });
  });

  it("cannot restore cleared module values when a request ignores cancellation", async () => {
    const old = deferred<{ value: number }>();
    get.mockReturnValueOnce(old.promise);
    const pending = loadHomeModule("context:fixture", "/api/home/summary");
    clearHomeModuleCache();
    old.resolve({ value: 7 });
    await pending;
    expect(cachedHomeModule("context:fixture")).toBeNull();
    expect(get.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
