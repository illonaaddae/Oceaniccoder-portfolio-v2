import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { PROJECTS, todo, type Project } from "../data";
import { TodoNote } from "../shared";
import { buildChapters } from "./CodeCase";

const project = { slug: "x", name: "X", built: [], problem: "", result: "" } as unknown as Project;
const ids = (story: Parameters<typeof buildChapters>[1], p: Project = project) =>
  buildChapters(p, story).map((c) => c.id);

describe("case study chapters", () => {
  it("leaves out every chapter the dashboard left empty", () => {
    expect(ids({ id: "x", features: [], stack: [], challenge: "  " })).toEqual([]);
  });

  it("keeps the chapters that have words, in order", () => {
    expect(
      ids({ id: "x", features: [], stack: ["React"], challenge: "Slow.", lessons: "Ship." }),
    ).toEqual(["problem", "built", "learned"]);
  });
});

describe("case study chapters without a dashboard story", () => {
  it("shows none for a dashboard project with no words yet", () => {
    expect(ids(undefined)).toEqual([]);
  });

  it("leaves out a chapter, or a built item, that is still to fill in", () => {
    const p = {
      ...project,
      problem: todo("How orders came in"),
      built: ["Ordering for one kitchen.", todo("The things that matter most")],
      result: todo("How the week runs now"),
    } as Project;
    const chapters = buildChapters(p, undefined);
    expect(chapters.map((c) => c.id)).toEqual(["built"]);
    const { container } = render(<>{chapters[0].content}</>);
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container).toHaveTextContent("Ordering for one kitchen.");
  });

  it("keeps the chapters that have words, in order", () => {
    const p = { ...project, problem: "Slow.", built: ["A site."], result: "Faster." } as Project;
    expect(ids(undefined, p)).toEqual(["problem", "built", "changed"]);
  });

  it.each(PROJECTS.map((p) => [p.name, p] as const))(
    "shows no placeholder on %s's page",
    (_name, p) => {
      const { container } = render(
        <>
          {buildChapters(p, undefined).map((c) => (
            <section key={c.id}>{c.content}</section>
          ))}
        </>,
      );
      expect(container).not.toHaveTextContent(/to fill in/i);
      expect(container.querySelector(".todo")).toBeNull();
    },
  );
});

describe("TodoNote", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders nothing in a production build", () => {
    vi.stubEnv("DEV", false);
    const { container } = render(<TodoNote value={todo("Screens from the live site")} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the note while developing", () => {
    vi.stubEnv("DEV", true);
    const { container } = render(<TodoNote value={todo("Screens from the live site")} />);
    expect(container).toHaveTextContent("to fill in");
  });
});
