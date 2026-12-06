import React, { useState } from "react";
import { FaBars, FaTimes, FaChevronLeft, FaChevronRight } from "react-icons/fa";
import { SidebarHeader } from "./SidebarParts/SidebarHeader";
import { SidebarNav } from "./SidebarParts/SidebarNav";
import { SidebarFooter } from "./SidebarParts/SidebarFooter";
import { allTabs } from "./SidebarParts/tabs";
import type { SidebarProps } from "./SidebarParts/types";
import type { TabType } from "./SidebarParts/types";

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  theme,
  onLogout,
  isReadOnly = false,
  pendingBookings = 0,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  // The public /dashboard is a read-only showcase. These are either private
  // (money, bookings, traffic, config) or operator-only maintenance tools —
  // Storage is a cleanup utility that renders empty for a visitor, so it was
  // advertising a tab with nothing behind it.
  const PRIVATE_TABS: TabType[] = [
    "settings",
    "bookings",
    "client-work",
    "quotes",
    "maintenance",
    "emails",
    "invoices",
    "payments",
    "analytics",
    "storage",
    "finance",
    "cv",
  ];

  const tabs = isReadOnly ? allTabs.filter((tab) => !PRIVATE_TABS.includes(tab.id)) : allTabs;

  const handleTabChange = (tab: TabType) => {
    onTabChange(tab);
    setIsOpen(false);
  };

  return (
    <>
      {/* Mobile Menu Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`lg:hidden fixed top-3 left-3 z-[60] p-2.5 rounded-lg backdrop-blur-xl border transition-all duration-300 touch-manipulation ${
          theme === "dark"
            ? "bg-slate-900/90 border-white/20 text-white hover:bg-slate-800/90 active:bg-slate-700/90"
            : "bg-white/90 border-oceanic-200/40 text-slate-900 hover:bg-white active:bg-gray-100"
        } shadow-lg`}
        aria-label={isOpen ? "Close menu" : "Open menu"}
      >
        {isOpen ? <FaTimes className="text-lg" /> : <FaBars className="text-lg" />}
      </button>

      {/* Mobile Overlay */}
      {isOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-[45]"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-[100dvh] w-64 flex flex-col transition-all duration-300 ${
          isCollapsed ? "lg:w-20" : "lg:w-64"
        } ${
          theme === "dark"
            ? "bg-[#111827] border-r border-gray-800 shadow-xl shadow-black/30"
            : "bg-gradient-to-b from-white/80 to-white/60 border-r border-oceanic-200/30 shadow-xl shadow-oceanic-100/10"
        } backdrop-blur-xl z-[50] ${
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Desktop collapse toggle */}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className={`hidden lg:flex absolute -right-3 top-20 z-[55] w-6 h-6 items-center justify-center rounded-full border shadow-md transition-all duration-200 ${
              theme === "dark"
                ? "bg-[#111827] border-gray-700 text-gray-300 hover:text-oceanic-400 hover:border-oceanic-500/50"
                : "bg-white border-oceanic-200 text-slate-600 hover:text-oceanic-600 hover:border-oceanic-400/60"
            }`}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <FaChevronRight className="text-[10px]" />
            ) : (
              <FaChevronLeft className="text-[10px]" />
            )}
          </button>
        )}

        <SidebarHeader theme={theme} isCollapsed={isCollapsed} />
        <SidebarNav
          tabs={tabs}
          activeTab={activeTab}
          theme={theme}
          onTabChange={handleTabChange}
          pendingBookings={pendingBookings}
          isCollapsed={isCollapsed}
        />
        <SidebarFooter
          theme={theme}
          isReadOnly={isReadOnly}
          onLogout={onLogout}
          isCollapsed={isCollapsed}
        />
      </aside>
    </>
  );
};
