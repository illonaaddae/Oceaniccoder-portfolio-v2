import type { Testimonial } from "@/types";

export interface TestimonialFormState {
  name: string;
  role: string;
  company: string;
  content: string;
  image: string;
  rating: number;
  featured: boolean;
  order: number;
}

export interface TestimonialFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Rejects when the save failed; the drawer then stays open. */
  onSubmit: (testimonial: Omit<Testimonial, "$id" | "$createdAt">) => Promise<void>;
  theme: "light" | "dark";
  editingTestimonial?: Testimonial | null;
  /** Publishes a visitor's testimonial that waits for approval. */
  onApprove?: (id: string) => Promise<void>;
  /** Deletes without asking; the drawer asks first. */
  onDelete?: (id: string) => Promise<void>;
}
