import type { Project, ProjectKind } from "@/types";

export interface ProjectFormData {
  kind: ProjectKind;
  title: string;
  description: string;
  longDescription: string;
  category: string;
  technologies: string[];
  image: string;
  liveUrl: string;
  githubUrl: string;
  demoVideoUrl: string;
  featured: boolean;
  status: string;
  year: string;
  slug: string;
  timeline: string;
  role: string;
  teamSize: string;
  challenge: string;
  solution: string;
  results: string;
  lessonsLearned: string;
  keyFeatures: string[];
  screenshots: string[];
}

export interface ProjectFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (project: Omit<Project, "$id" | "$createdAt">) => Promise<void>;
  theme: "light" | "dark";
  editingProject?: Project | null;
  /** Deletes the project being edited (it asks first); the drawer closes after. */
  onDelete?: (id: string) => Promise<void>;
}

export interface FormFieldProps {
  form: ProjectFormData;
  setForm: React.Dispatch<React.SetStateAction<ProjectFormData>>;
  theme: "light" | "dark";
  /** Prefix for the fields' ids, unique to this form. */
  idp: string;
}

export const DEFAULT_FORM_DATA: ProjectFormData = {
  // A new project is personal unless she says it was for a client.
  kind: "personal",
  title: "",
  description: "",
  longDescription: "",
  category: "",
  technologies: [],
  image: "",
  liveUrl: "",
  githubUrl: "",
  demoVideoUrl: "",
  featured: false,
  status: "Completed",
  year: new Date().getFullYear().toString(),
  slug: "",
  timeline: "",
  role: "",
  teamSize: "",
  challenge: "",
  solution: "",
  results: "",
  lessonsLearned: "",
  keyFeatures: [],
  screenshots: [],
};
