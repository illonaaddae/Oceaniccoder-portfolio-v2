import { describe, it, expect, vi, beforeEach } from "vitest";

const manageCreate = vi.fn();
const manageUpdate = vi.fn();
const setProjectCaseStudy = vi.fn();
vi.mock("./dataApi", () => ({
  getRow: vi.fn(),
  listRows: vi.fn(),
  manageDelete: vi.fn(),
  manageCreate: (...args: unknown[]) => manageCreate(...args),
  manageUpdate: (...args: unknown[]) => manageUpdate(...args),
}));
vi.mock("./projectVideos", () => ({
  getProjectVideoMap: vi.fn(),
  setProjectVideo: vi.fn(),
  deleteProjectVideo: vi.fn(),
}));
vi.mock("./projectCaseStudies", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./projectCaseStudies")>()),
  setProjectCaseStudy: (...args: unknown[]) => setProjectCaseStudy(...args),
}));

const { createProject, updateProject } = await import("./projects");
const LATER = { cvText: "later" };

beforeEach(() => {
  manageCreate.mockReset().mockResolvedValue({ $id: "p9" });
  manageUpdate.mockReset().mockResolvedValue({ $id: "p1" });
  setProjectCaseStudy.mockReset().mockResolvedValue(undefined);
});

// The server writes the project's CV text with AI once per save: on the case
// study request when one follows, else on the project request.
describe("project saves and CV text", () => {
  it("leaves the CV text to the case study when a new project has one", async () => {
    await createProject({ title: "Tide", challenge: "Queues." } as never);
    expect(manageCreate.mock.calls[0][2]).toEqual(LATER);
    expect(setProjectCaseStudy).toHaveBeenCalledWith(
      "p9",
      expect.objectContaining({ challenge: "Queues." }),
    );
  });

  it("asks for the text on the project request when there's no case study", async () => {
    await createProject({ title: "Tide" } as never);
    expect(manageCreate.mock.calls[0][2]).toBeUndefined();
  });

  it("does the same for an edit", async () => {
    await updateProject("p1", { title: "Tide", results: "Fewer queues." });
    expect(manageUpdate.mock.calls[0][3]).toEqual(LATER);
    await updateProject("p1", { title: "Tide" });
    expect(manageUpdate.mock.calls[1][3]).toBeUndefined();
  });
});
