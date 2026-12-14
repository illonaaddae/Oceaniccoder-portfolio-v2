import type { Certification } from "@/types";

export interface CertificationFormState {
  title: string;
  issuer: string;
  date: string;
  dateMonth: string;
  dateYear: string;
  certificationType: string;
  credential: string;
  skills: string[];
  platform: string;
  downloadLink: string;
  verifyLink: string;
  platformColor: string;
  image: string;
  previewImage: string;
  previewWidth: number;
  previewHeight: number;
  previewOf: string;
  platformIconUrl: string;
}

export interface CertificationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (cert: Omit<Certification, "$id" | "$createdAt">) => Promise<void>;
  theme: "light" | "dark";
  editingCertification?: Certification | null;
  /** Deletes after its own confirm; throws "cancelled" when she backs out. */
  onDelete?: (id: string) => Promise<void>;
}
