import { describe, expect, it } from "vitest";
import { isNewBuild } from "../src/client/lib/buildInfo";

describe("build update detection", () => {
  const client = { version: "0.8.7", gitSha: "abcdef1", buildTime: null };
  it("detects versions and different valid commit IDs without exposing public build metadata", () => {
    expect(isNewBuild(client, { version: "0.8.8" })).toBe(true);
    expect(isNewBuild(client, { ...client, gitSha: "abcdef2" })).toBe(true);
    expect(isNewBuild(client, client)).toBe(false);
    expect(isNewBuild(client, { ...client, gitSha: "ABCDEF1" })).toBe(false);
    for (const gitSha of [undefined, "dev", "unknown", ""]) expect(isNewBuild(client, { version: client.version, gitSha })).toBe(false);
    expect(isNewBuild({ ...client, gitSha: "dev" }, { ...client, gitSha: "abcdef2" })).toBe(false);
  });
});
