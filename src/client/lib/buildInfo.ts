import { APP_VERSION, formatBuildLabel, type BuildInfo } from "../../shared/version";

declare const __APP_GIT_SHA__: string | undefined;

export function getClientBuildInfo(): BuildInfo {
  const gitSha = typeof __APP_GIT_SHA__ === "string" ? __APP_GIT_SHA__.slice(0, 7) : "dev";
  return { version: APP_VERSION, gitSha, buildTime: null };
}

export function formatClientBuildLabel(): string {
  return formatBuildLabel(getClientBuildInfo());
}

export function isNewBuild(client: BuildInfo, server: Partial<BuildInfo>): boolean {
  return Boolean(server.version && server.version !== client.version)
    || (/^[a-f0-9]{7}$/i.test(server.gitSha ?? "") && /^[a-f0-9]{7}$/i.test(client.gitSha)
      && server.gitSha?.toLowerCase() !== client.gitSha.toLowerCase());
}
