import type { Skill, Project, Certification } from "@/types";

interface EntitySubmitDeps {
  editingProject: Project | null;
  editingSkill: Skill | null;
  editingCertification: Certification | null;
  handleAddProject: (data: Omit<Project, "$id">) => Promise<void>;
  handleUpdateProject: (id: string, data: Omit<Project, "$id">) => Promise<void>;
  handleAddSkill: (data: Omit<Skill, "$id">) => Promise<void>;
  handleUpdateSkill: (id: string, data: Omit<Skill, "$id">) => Promise<void>;
  handleAddCertification: (data: Omit<Certification, "$id">) => Promise<void>;
  handleUpdateCertification: (id: string, data: Omit<Certification, "$id">) => Promise<void>;
  closeProjectModal: () => void;
  closeSkillModal: () => void;
  closeCertModal: () => void;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
}

export function createEntitySubmitHandlers(deps: EntitySubmitDeps) {
  const handleProjectSubmit = async (data: Omit<Project, "$id">) => {
    try {
      if (deps.editingProject) {
        await deps.handleUpdateProject(deps.editingProject.$id, data);
        deps.showSuccess(`Saved "${data.title}".`);
      } else {
        await deps.handleAddProject(data);
        deps.showSuccess(`Created "${data.title}".`);
      }
      deps.closeProjectModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      deps.showError(`Couldn't save the project: ${msg}`);
      // The form keeps the drawer open on a failure, so the edits survive.
      throw err;
    }
  };

  const handleSkillSubmit = async (data: Omit<Skill, "$id">) => {
    try {
      if (deps.editingSkill) {
        await deps.handleUpdateSkill(deps.editingSkill.$id, data);
        deps.showSuccess(`Saved "${data.name}".`);
      } else {
        await deps.handleAddSkill(data);
        deps.showSuccess(`Added "${data.name}".`);
      }
      deps.closeSkillModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      deps.showError(`Couldn't save the skill: ${msg}`);
      // The form keeps the drawer open on a failure, so the edits survive.
      throw err;
    }
  };

  const handleCertSubmit = async (data: Omit<Certification, "$id">) => {
    try {
      if (deps.editingCertification) {
        await deps.handleUpdateCertification(deps.editingCertification.$id, data);
        deps.showSuccess(`Saved "${data.title}".`);
      } else {
        await deps.handleAddCertification(data);
        deps.showSuccess(`Added "${data.title}".`);
      }
      deps.closeCertModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      deps.showError(`Couldn't save the certification: ${msg}`);
      // The form keeps the drawer open on a failure, so the edits survive.
      throw err;
    }
  };

  return { handleProjectSubmit, handleSkillSubmit, handleCertSubmit };
}
