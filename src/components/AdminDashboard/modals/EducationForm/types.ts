import type { Education } from "@/types";

/** The drawer's fields. Dates as month and year; GPA as score and scale. */
export interface EducationFormState {
  institution: string;
  location: string;
  universityLogo: string;
  initials: string;
  degree: string;
  field: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  isOngoing: boolean;
  /** classHonours's value: "", "First Class", "In Progress"… */
  honours: string;
  gpaScore: string;
  gpaScale: string;
  description: string;
  isVisible: boolean;
}

export interface EducationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (edu: Omit<Education, "$id">) => Promise<void>;
  theme: "light" | "dark";
  editingEducation?: Education | null;
  /** Deletes the programme; the drawer asks first. */
  onDelete?: (id: string) => Promise<void>;
}
