import type { Journey } from "@/types";

export interface JourneyFormState {
  role: string;
  company: string;
  location: string;
  /** "01" to "12", or "" when only the year is known. */
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  isOngoing: boolean;
  description: string;
  achievements: string[];
}

export interface JourneyFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (item: Omit<Journey, "$id">) => Promise<void>;
  theme: "light" | "dark";
  editingJourney?: Journey | null;
  /** Deletes the role; the drawer asks first. */
  onDelete?: (id: string) => Promise<void>;
}
