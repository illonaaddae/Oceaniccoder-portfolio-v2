import type { GalleryImage, Education, Journey } from "@/types";

interface ContentSubmitDeps {
  editingEducation: Education | null;
  editingJourney: Journey | null;
  editingGalleryImage: GalleryImage | null;
  handleAddEducation: (data: Omit<Education, "$id">) => Promise<void>;
  handleUpdateEducation: (id: string, data: Omit<Education, "$id">) => Promise<void>;
  handleAddJourney: (data: Omit<Journey, "$id">) => Promise<void>;
  handleUpdateJourney: (id: string, data: Omit<Journey, "$id">) => Promise<void>;
  handleAddGalleryImage: (data: Omit<GalleryImage, "$id">) => Promise<void>;
  handleUpdateGalleryImage: (id: string, data: Omit<GalleryImage, "$id">) => Promise<void>;
  closeEducationModal: () => void;
  closeJourneyModal: () => void;
  closeGalleryModal: () => void;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
}

export function createContentSubmitHandlers(deps: ContentSubmitDeps) {
  // The drawers stay open on a failed save, with the edits: so each rethrows.
  const handleEducationSubmit = async (data: Omit<Education, "$id">) => {
    const what = [data.degree, data.institution].filter(Boolean).join(", ");
    try {
      if (deps.editingEducation) {
        await deps.handleUpdateEducation(deps.editingEducation.$id, data);
        deps.showSuccess(`Saved "${what}".`);
      } else {
        await deps.handleAddEducation(data);
        deps.showSuccess(`Added "${what}".`);
      }
      deps.closeEducationModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      deps.showError(`Couldn't save the programme: ${msg}`);
      throw err;
    }
  };

  const handleJourneySubmit = async (data: Omit<Journey, "$id">) => {
    const what = [data.role, data.company].filter(Boolean).join(", ");
    try {
      if (deps.editingJourney) {
        await deps.handleUpdateJourney(deps.editingJourney.$id, data);
        deps.showSuccess(`Saved "${what}".`);
      } else {
        await deps.handleAddJourney(data);
        deps.showSuccess(`Added "${what}".`);
      }
      deps.closeJourneyModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      deps.showError(`Couldn't save the role: ${msg}`);
      throw err;
    }
  };

  const handleGallerySubmit = async (data: Omit<GalleryImage, "$id">) => {
    const what = data.alt?.trim() || "the image";
    try {
      if (deps.editingGalleryImage) {
        await deps.handleUpdateGalleryImage(deps.editingGalleryImage.$id, data);
        deps.showSuccess(`Saved "${what}".`);
      } else {
        await deps.handleAddGalleryImage(data);
        deps.showSuccess(`Added "${what}".`);
      }
      deps.closeGalleryModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      deps.showError(`Couldn't save the image: ${msg}`);
      // The drawer stays open with the edits.
      throw err;
    }
  };

  return { handleEducationSubmit, handleJourneySubmit, handleGallerySubmit };
}
