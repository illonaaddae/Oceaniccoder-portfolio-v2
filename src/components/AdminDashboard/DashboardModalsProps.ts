import type {
  Skill,
  Project,
  Certification,
  GalleryImage,
  Education,
  Journey,
  Testimonial,
} from "@/types";

export interface DashboardModalsProps {
  theme: "light" | "dark";
  showProjectModal: boolean;
  editingProject: Project | null;
  onCloseProject: () => void;
  onSubmitProject: (data: Omit<Project, "$id">) => Promise<void>;
  /** Deletes a project after asking; throws "cancelled" when she says no. */
  onDeleteProject?: (id: string) => Promise<void>;
  onDeleteCert?: (id: string) => Promise<void>;
  onDeleteSkill?: (id: string) => Promise<void>;
  onDeleteEducation?: (id: string) => Promise<void>;
  onDeleteJourney?: (id: string) => Promise<void>;
  showSkillModal: boolean;
  editingSkill: Skill | null;
  onCloseSkill: () => void;
  onSubmitSkill: (data: Omit<Skill, "$id">) => Promise<void>;
  showCertModal: boolean;
  editingCertification: Certification | null;
  onCloseCert: () => void;
  onSubmitCert: (data: Omit<Certification, "$id">) => Promise<void>;
  showEducationModal: boolean;
  editingEducation: Education | null;
  onCloseEducation: () => void;
  onSubmitEducation: (data: Omit<Education, "$id">) => Promise<void>;
  showJourneyModal: boolean;
  editingJourney: Journey | null;
  onCloseJourney: () => void;
  onSubmitJourney: (data: Omit<Journey, "$id">) => Promise<void>;
  showGalleryModal: boolean;
  editingGalleryImage: GalleryImage | null;
  onCloseGallery: () => void;
  onSubmitGallery: (data: Omit<GalleryImage, "$id">) => Promise<void>;
  onDeleteGallery?: (id: string) => Promise<void>;
  /** How many images there are, so a new one goes last. */
  galleryCount?: number;
  showTestimonialModal: boolean;
  editingTestimonial: Testimonial | null;
  onCloseTestimonial: () => void;
  onSubmitTestimonial: (data: Omit<Testimonial, "$id">) => Promise<void>;
  onApproveTestimonial?: (id: string) => Promise<void>;
  onDeleteTestimonial?: (id: string) => Promise<void>;
}
