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

export interface AdminDashboardProps {
  onLogout?: () => void;
  isReadOnly?: boolean;
}

export interface DeleteConfirmState {
  show: boolean;
  type:
    | "message"
    | "skill"
    | "project"
    | "certification"
    | "education"
    | "journey"
    | "gallery"
    | "blogPost"
    | null;
  id: string | null;
  name?: string;
}
