import type { AppData } from "../types";
import type { DashboardResource } from "../../../shared/types";
import type { SystemSettingsDto } from "../../lib/api";
import type { SettingsSection } from "../settings/SettingsHub";
import type { DashboardMode } from "./DashboardLaunchpad";

export type DashboardProps = {
  data: AppData;
  username: string;
  systemSettings: SystemSettingsDto;
  mode: DashboardMode;
  onModeChange: (mode: DashboardMode) => void;
  ready: boolean;
  onRefresh: () => Promise<void>;
  onPatchResource: (id: string, body: Record<string, unknown>) => Promise<void>;
  onRunCheck: (resource: DashboardResource) => Promise<void>;
  onPatchGroup: (id: string, body: Record<string, unknown>) => Promise<void>;
  onOpenServices: () => void;
  onAddServiceTemplate: (templateId: string) => void;
  onOpenSettings: (section?: SettingsSection) => void;
  onEditService: (resource: DashboardResource) => void;
  onReorder: (orderedIds: string[]) => Promise<void>;
};
