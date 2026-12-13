import { useDashboardCore } from "./useDashboardCore";
import { useDashboardHandlers } from "./useDashboardHandlers";
import { useTabParam } from "./shell/useTabParam";

export function useDashboardState(isReadOnly: boolean) {
  const core = useDashboardCore();
  // The open tab lives in the address (?tab=), so reload and Back keep it.
  const [activeTab, setActiveTab] = useTabParam(isReadOnly);
  const handlers = useDashboardHandlers(
    isReadOnly,
    core.showError,
    core.showSuccess,
    core.adminData,
  );
  return { ...core, ...handlers, activeTab, setActiveTab };
}

export type DashboardState = ReturnType<typeof useDashboardState>;
