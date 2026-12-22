import React from "react";
import { useDashboardState } from "./useDashboardState";
import { buildTabContentProps } from "./buildTabContentProps";
import { buildModalsProps } from "./buildModalsProps";
import { DashShell } from "./shell/DashShell";
import { FILTER_TABS } from "./shell/nav";
import { TabContent } from "./TabContent";
import { DashboardModals } from "./DashboardModals";
import { DeleteConfirmModal } from "./DeleteConfirmModal";
import { ToastContainer } from "./Toast";
import type { AdminDashboardProps } from "./types";
import { waitingCounts } from "./useNotifications";
import { ConfirmProvider } from "./ConfirmContext";
import { DashContext, type DashActions } from "./shell/DashContext";
import { setAdminReads } from "@/services/api/dataApi";
import { clearAllBackups } from "./tabs/Quotes/draftBackup";

// The provider has to sit above DashboardLayout, not inside it:
// useDashboardState calls useConfirm() (through useAdminData), and a hook only
// sees providers rendered by its component's ancestors.
export const AdminDashboard: React.FC<AdminDashboardProps> = (props) => (
  <ConfirmProvider>
    <DashboardLayout {...props} />
  </ConfirmProvider>
);

const DashboardLayout: React.FC<AdminDashboardProps> = ({ onLogout, isReadOnly = false }) => {
  // Unsaved quote copies hold client details; they don't outlive the session.
  const signOut = () => {
    clearAllBackups();
    onLogout?.();
  };
  // The signed-in dashboard reads every row (drafts, hidden, pending) through
  // /api/manage. Set during render so it's on before any data effect runs;
  // dataApi also checks the /admin path, so public pages stay on /api/data.
  setAdminReads(!isReadOnly);

  const s = useDashboardState(isReadOnly);
  const { activeTab: tab, setActiveTab: setTab, setSearchQuery } = s;

  // What's waiting, beside each tab: new messages and briefs, pending
  // bookings, comments to approve.
  const counts = React.useMemo(() => waitingCounts(s.notifications), [s.notifications]);

  // What a tab can reach without prop drilling: toasts, and a nudge to
  // recount what's waiting after it changes something.
  const { showSuccess, showError, reloadNotifications } = s;
  const actions = React.useMemo<DashActions>(
    () => ({
      toast: { success: showSuccess, error: showError },
      refreshWaiting: reloadNotifications,
    }),
    [showSuccess, showError, reloadNotifications],
  );

  // Each tab starts unfiltered.
  React.useEffect(() => setSearchQuery(""), [tab, setSearchQuery]);

  return (
    // The redesign's tokens and fonts: white in light mode, navy in dark.
    <DashContext.Provider value={actions}>
      <div className="rd code" data-niche="code" data-mode={s.theme}>
        <DashShell
          tab={tab}
          onTab={setTab}
          isReadOnly={isReadOnly}
          theme={s.theme}
          onToggleTheme={s.toggleTheme}
          onSignOut={isReadOnly || !onLogout ? undefined : signOut}
          counts={counts}
          notifications={isReadOnly ? undefined : s.notifications}
          filter={
            FILTER_TABS.includes(tab) ? { value: s.searchQuery, onChange: setSearchQuery } : null
          }
        >
          <TabContent {...buildTabContentProps(s, isReadOnly, counts)} />
        </DashShell>
        <DashboardModals {...buildModalsProps(s)} />
        <DeleteConfirmModal
          deleteConfirm={s.deleteConfirmHook.deleteConfirm}
          theme={s.theme}
          onConfirm={s.deleteConfirmHook.confirmDelete}
          onCancel={s.deleteConfirmHook.cancelDelete}
        />
        <ToastContainer toasts={s.toasts} onRemove={s.removeToast} theme={s.theme} />
      </div>
    </DashContext.Provider>
  );
};

export default AdminDashboard;
