import { useEffect, useRef, useState } from "react";
import type React from "react";
import type { Certification } from "@/types";
import type { CertificationFormState } from "./types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const parseCertDate = (dateStr: string): { month: string; year: string } => {
  if (!dateStr) return { month: "", year: "" };
  // A bare year, like most of the older certificates.
  if (/^\d{4}$/.test(dateStr.trim())) return { month: "", year: dateStr.trim() };
  // Try "Month YYYY" format e.g. "December 2024"
  const parts = dateStr.trim().split(" ");
  if (parts.length === 2) {
    const monthIndex = MONTH_NAMES.findIndex((m) => m.toLowerCase() === parts[0].toLowerCase());
    if (monthIndex >= 0 && /^\d{4}$/.test(parts[1])) {
      return { month: String(monthIndex + 1).padStart(2, "0"), year: parts[1] };
    }
  }
  return { month: "", year: "" };
};

export const formatCertDate = (month: string, year: string): string => {
  if (!year) return "";
  if (!month) return year;
  const idx = parseInt(month, 10) - 1;
  return `${MONTH_NAMES[idx]} ${year}`;
};

const DEFAULT_FORM: CertificationFormState = {
  title: "",
  issuer: "",
  date: "",
  dateMonth: "",
  dateYear: "",
  certificationType: "",
  credential: "",
  skills: [],
  platform: "",
  downloadLink: "",
  verifyLink: "",
  platformColor: "#3b82f6",
  image: "",
  platformIconUrl: "",
};

export function useCertificationForm(
  editingCertification: Certification | null | undefined,
  isOpen: boolean,
  onSubmit: (cert: Omit<Certification, "$id" | "$createdAt">) => Promise<void>,
  onClose: () => void,
) {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<CertificationFormState>({ ...DEFAULT_FORM });
  const [newSkill, setNewSkill] = useState("");
  // What the drawer opened with, to tell whether closing would lose anything.
  const opened = useRef<CertificationFormState>({ ...DEFAULT_FORM });

  useEffect(() => {
    let next: CertificationFormState;
    if (editingCertification) {
      const { month, year } = parseCertDate(editingCertification.date || "");
      next = {
        title: editingCertification.title || "",
        issuer: editingCertification.issuer || "",
        date: editingCertification.date || "",
        dateMonth: month,
        dateYear: year,
        certificationType: editingCertification.certificationType || "",
        credential: editingCertification.credential || "",
        skills: editingCertification.skills || [],
        platform: editingCertification.platform || "",
        downloadLink: editingCertification.downloadLink || "",
        verifyLink: editingCertification.verifyLink || "",
        platformColor: editingCertification.platformColor || "#3b82f6",
        image: editingCertification.image || "",
        platformIconUrl: editingCertification.platformIconUrl || "",
      };
    } else {
      next = { ...DEFAULT_FORM };
    }
    opened.current = next;
    setForm(next);
    setNewSkill("");
  }, [editingCertification, isOpen]);

  /** Whether closing now would lose something, a half-typed skill included. */
  const isDirty = () =>
    JSON.stringify(form) !== JSON.stringify(opened.current) || !!newSkill.trim();

  const updateForm = (updates: Partial<CertificationFormState>) =>
    setForm((prev) => ({ ...prev, ...updates }));

  const handleAddSkill = () => {
    const trimmed = newSkill.trim();
    if (trimmed && !form.skills.includes(trimmed)) {
      updateForm({ skills: [...form.skills, trimmed] });
      setNewSkill("");
    }
  };

  const handleRemoveSkill = (skill: string) => {
    updateForm({ skills: form.skills.filter((s) => s !== skill) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      const { dateMonth, dateYear, certificationType, ...rest } = form;
      await onSubmit({
        ...rest,
        // The dropdown's "custom" sentinel is never a real type.
        certificationType: certificationType === "__custom__" ? "" : certificationType,
        date: formatCertDate(dateMonth, dateYear) || form.date,
      });
      onClose();
    } catch {
      // The save said what went wrong (a toast); the drawer stays open with
      // the edits, so nothing typed is lost.
    } finally {
      setLoading(false);
    }
  };

  return {
    form,
    updateForm,
    loading,
    newSkill,
    setNewSkill,
    handleAddSkill,
    handleRemoveSkill,
    handleSubmit,
    isDirty,
  };
}
