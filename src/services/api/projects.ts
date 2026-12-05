import { COLLECTIONS } from "./collections";
import type { Project } from "../../types";
import { getRow, listRows, manageCreate, manageDelete, manageUpdate } from "./dataApi";
import { getProjectVideoMap, setProjectVideo, deleteProjectVideo } from "./projectVideos";
import {
  getProjectCaseStudyMap,
  setProjectCaseStudy,
  deleteProjectCaseStudy,
  pickCaseStudyFields,
  hasAnyCaseStudyContent,
} from "./projectCaseStudies";

// /api/manage writes a project's CV text with AI after a save. When a case
// study write follows, the project request says so and the AI runs once, on
// the case study request, with all the facts (api/manage/index.js cvChange).
const CV_TEXT_LATER = { cvText: "later" };

// Strip fields the Appwrite "projects" collection doesn't have. The collection
// hit the per-row attribute-size cap, so demoVideoUrl is stored in a separate
// `project_videos` collection (see projectVideos.ts). We split writes — the
// demoVideoUrl field goes there, everything else goes to projects.
// Also drop Appwrite system fields ($id, $createdAt, etc.) which the SDK
// rejects on writes.
function stripUnknownAttrs(data: Record<string, unknown>): Record<string, unknown> {
  const blocked = new Set([
    "demoVideoUrl",
    "challenge",
    "solution",
    "results",
    "$id",
    "$createdAt",
    "$updatedAt",
    "$permissions",
    "$databaseId",
    "$collectionId",
  ]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (!blocked.has(k)) out[k] = v;
  }
  return out;
}

// Merge demoVideoUrl from project_videos collection into the project list.
async function joinVideos(projects: Project[]): Promise<Project[]> {
  try {
    const map = await getProjectVideoMap();
    return projects.map((p) => (map[p.$id] ? { ...p, demoVideoUrl: map[p.$id] } : p));
  } catch {
    // If videos collection is unreachable, return projects without the join.
    return projects;
  }
}

// Merge challenge, solution and results from project_case_studies.
async function joinCaseStudies(projects: Project[]): Promise<Project[]> {
  try {
    const map = await getProjectCaseStudyMap();
    return projects.map((p) => (map[p.$id] ? { ...p, ...map[p.$id] } : p));
  } catch {
    // A missing or unreachable collection must not take the projects page down.
    return projects;
  }
}

async function joinSideCollections(projects: Project[]): Promise<Project[]> {
  return joinCaseStudies(await joinVideos(projects));
}

export async function getProjects(): Promise<Project[]> {
  const response = await listRows(COLLECTIONS.PROJECTS, { orderBy: "$createdAt", dir: "desc" });
  const projects = response.documents as unknown as Project[];
  return joinSideCollections(projects);
}

export async function getFeaturedProjects(): Promise<Project[]> {
  const response = await listRows(COLLECTIONS.PROJECTS, { where: { featured: true } });
  const projects = response.documents as unknown as Project[];
  return joinSideCollections(projects);
}

export async function getProjectById(projectId: string): Promise<Project> {
  const doc = await getRow<Project>(COLLECTIONS.PROJECTS, projectId);
  const joined = await joinSideCollections([doc]);
  return joined[0];
}

export async function createProject(
  project: Omit<Project, "$id" | "$createdAt">,
): Promise<Project> {
  const caseStudy = pickCaseStudyFields(project as Record<string, unknown>);
  const result = await manageCreate<Project>(
    COLLECTIONS.PROJECTS,
    stripUnknownAttrs(project as Record<string, unknown>),
    hasAnyCaseStudyContent(caseStudy) ? CV_TEXT_LATER : undefined,
  );

  // Write demoVideoUrl to side collection if provided.
  if (project.demoVideoUrl) {
    try {
      await setProjectVideo(result.$id, project.demoVideoUrl);
      result.demoVideoUrl = project.demoVideoUrl;
    } catch (err) {
      console.error("Failed to save project video:", err);
    }
  }

  // Same for the narrative fields, which live in project_case_studies because
  // the projects collection is at its row size cap.
  try {
    await setProjectCaseStudy(result.$id, caseStudy);
    Object.assign(result, caseStudy);
  } catch (err) {
    console.error("Failed to save project case study:", err);
  }

  return result;
}

export async function updateProject(
  projectId: string,
  project: Partial<Omit<Project, "$id" | "$createdAt">>,
): Promise<Project> {
  // Only touch the case study row when the caller actually sent one of the
  // fields, so a partial update cannot wipe writing it never saw.
  const sentCaseStudyField = ["challenge", "solution", "results"].some(
    (field) => (project as Record<string, unknown>)[field] !== undefined,
  );
  const caseStudy = pickCaseStudyFields(project as Record<string, unknown>);
  const result = await manageUpdate<Project>(
    COLLECTIONS.PROJECTS,
    projectId,
    stripUnknownAttrs(project as Record<string, unknown>),
    sentCaseStudyField && hasAnyCaseStudyContent(caseStudy) ? CV_TEXT_LATER : undefined,
  );

  // demoVideoUrl is intentional control: undefined means "leave alone",
  // empty string means "delete existing video row", non-empty means "upsert".
  if (project.demoVideoUrl !== undefined) {
    try {
      await setProjectVideo(projectId, project.demoVideoUrl);
      result.demoVideoUrl = project.demoVideoUrl || undefined;
    } catch (err) {
      console.error("Failed to update project video:", err);
    }
  }

  if (sentCaseStudyField) {
    try {
      await setProjectCaseStudy(projectId, caseStudy);
      Object.assign(result, caseStudy);
    } catch (err) {
      console.error("Failed to update project case study:", err);
    }
  }

  return result;
}

export async function deleteProject(projectId: string): Promise<void> {
  // Best-effort cascade: remove video row first so admin sees no orphaned rows.
  try {
    await deleteProjectVideo(projectId);
  } catch (err) {
    console.error("Failed to cascade delete project video:", err);
  }
  try {
    await deleteProjectCaseStudy(projectId);
  } catch (err) {
    console.error("Failed to cascade delete project case study:", err);
  }
  await manageDelete(COLLECTIONS.PROJECTS, projectId);
}
