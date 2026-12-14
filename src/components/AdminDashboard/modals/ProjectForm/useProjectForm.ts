import { useState, useEffect, useRef } from "react";
import type { Project } from "@/types";
import type { ProjectFormData } from "./types";
import { DEFAULT_FORM_DATA } from "./types";
import { isClient } from "../../tabs/Projects/projectView";

type ListKey = "technologies" | "keyFeatures" | "screenshots";

export function useProjectForm(
  editingProject: Project | null | undefined,
  isOpen: boolean,
  onSubmit: (project: Omit<Project, "$id" | "$createdAt">) => Promise<void>,
  onClose: () => void,
) {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<ProjectFormData>({ ...DEFAULT_FORM_DATA });
  const [newTech, setNewTech] = useState("");
  const [newFeature, setNewFeature] = useState("");
  const [newScreenshot, setNewScreenshot] = useState("");
  // The form as it opened, to tell whether closing would lose anything.
  const opened = useRef<ProjectFormData>({ ...DEFAULT_FORM_DATA });

  useEffect(() => {
    let next: ProjectFormData;
    if (editingProject) {
      next = {
        kind: isClient(editingProject) ? "client" : "personal",
        title: editingProject.title || "",
        description: editingProject.description || "",
        longDescription: editingProject.longDescription || "",
        category: editingProject.category || "",
        technologies: editingProject.technologies || [],
        image: editingProject.image || "",
        liveUrl: editingProject.liveUrl || "",
        githubUrl: editingProject.githubUrl || "",
        demoVideoUrl: editingProject.demoVideoUrl || "",
        featured: editingProject.featured || false,
        status: editingProject.status || "Completed",
        year: editingProject.year || new Date().getFullYear().toString(),
        slug: editingProject.slug || "",
        timeline: editingProject.timeline || "",
        role: editingProject.role || "",
        teamSize: editingProject.teamSize || "",
        challenge: editingProject.challenge || "",
        solution: editingProject.solution || "",
        results: editingProject.results || "",
        lessonsLearned: editingProject.lessonsLearned || "",
        keyFeatures: editingProject.keyFeatures || [],
        screenshots: editingProject.screenshots || [],
      };
    } else {
      next = { ...DEFAULT_FORM_DATA };
    }
    opened.current = next;
    setForm(next);
    setNewTech("");
    setNewFeature("");
    setNewScreenshot("");
  }, [editingProject, isOpen]);

  /** Whether closing now would lose something, a half-typed list item included. */
  const isDirty = () =>
    JSON.stringify(form) !== JSON.stringify(opened.current) ||
    !!(newTech.trim() || newFeature.trim() || newScreenshot.trim());

  const addToList = (key: ListKey, value: string, resetFn: (v: string) => void) => {
    const trimmed = value.trim();
    if (trimmed && !form[key].includes(trimmed)) {
      setForm({ ...form, [key]: [...form[key], trimmed] });
      resetFn("");
    }
  };

  const removeFromList = (key: ListKey, value: string) => {
    setForm({ ...form, [key]: form[key].filter((item) => item !== value) });
  };

  const generateSlug = () => {
    const slug = form.title
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    setForm({ ...form, slug });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      await onSubmit(form);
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
    setForm,
    loading,
    newTech,
    setNewTech,
    newFeature,
    setNewFeature,
    newScreenshot,
    setNewScreenshot,
    addToList,
    removeFromList,
    generateSlug,
    handleSubmit,
    isDirty,
  };
}
