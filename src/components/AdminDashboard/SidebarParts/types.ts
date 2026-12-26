export type TabType =
  | "overview"
  | "messages"
  | "bookings"
  | "comments"
  | "skills"
  | "projects"
  | "certifications"
  | "gallery"
  | "education"
  | "journey"
  | "about"
  | "blog"
  | "testimonials"
  | "settings"
  | "client-work"
  | "invoices"
  | "payments"
  | "analytics"
  | "traffic"
  | "storage"
  | "quotes"
  | "maintenance"
  | "emails"
  | "finance"
  | "cv"
  | "links";

export interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: TabType) => void;
  theme: string | "light" | "dark";
  onLogout?: () => void;
  isReadOnly?: boolean;
  pendingBookings?: number;
  /** Desktop-only: collapse the sidebar to an icon-only rail. */
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}
