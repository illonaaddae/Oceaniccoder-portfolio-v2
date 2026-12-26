import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, useLocation } from "react-router-dom";
import { TRACKED_ROUTES } from "@/utils/analytics/routes";

// Each page as a stand-in heading: this file checks which page an address opens.
const page = (name: string) => () => <h1>{name}</h1>;
vi.mock("./code/CodeLayout", async () => {
  const { Outlet } = await import("react-router-dom");
  return { default: () => <Outlet /> };
});
vi.mock("./code/CodeHome", () => ({ default: page("Home") }));
vi.mock("./code/CodeWork", () => ({ default: page("Projects") }));
vi.mock("./code/CodeCase", () => ({ default: page("Case study") }));
vi.mock("./code/CodeAbout", () => ({ default: page("About") }));
vi.mock("./code/CodeBlog", () => ({ default: page("Blog") }));
vi.mock("./code/CodeBlogPost", () => ({ default: page("Post") }));
vi.mock("./BookPage", () => ({ default: page("Book a call") }));
vi.mock("./HelloPage", () => ({ default: page("Say hello") }));
vi.mock("./BriefPage", () => ({ default: page("Project brief") }));
vi.mock("./code/KindWords", () => ({
  KindWordsPage: page("Kind words"),
  KindWordsPreview: page("Kind words preview"),
}));
vi.mock("./code/legal/CodeLegal", () => ({
  CodePrivacy: page("Privacy"),
  CodeMaintenanceTerms: page("Maintenance terms"),
}));
vi.mock("./code/CodeNotFound", () => ({ default: page("Not found") }));
vi.mock("./links/LinksPage", () => ({ default: page("Links") }));
vi.mock("./DevPreviews", () => ({ default: page("Design preview") }));

function Where() {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="where">{`${pathname}${search}${hash}`}</p>;
}

async function openAt(path: string, App?: ComponentType) {
  const Site = App ?? (await import("./RedesignApp")).default;
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Site />
        <Where />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

describe("RedesignApp at the site root", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["/", "Home"],
    ["/projects", "Projects"],
    ["/projects/west-africa-wander", "Case study"],
    ["/about", "About"],
    ["/blog", "Blog"],
    ["/blog/a-post", "Post"],
    ["/book", "Book a call"],
    ["/hello", "Say hello"],
    ["/brief", "Project brief"],
    ["/kind-words", "Kind words"],
    ["/privacy", "Privacy"],
    ["/maintenance-terms", "Maintenance terms"],
    ["/links", "Links"],
    ["/nothing-here", "Not found"],
  ])("%s opens %s", async (path, name) => {
    await openAt(path);
    expect(await screen.findByRole("heading", { name })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(path);
  });

  it.each([
    ["/work", "/projects", "Projects"],
    ["/services", "/brief", "Project brief"],
    ["/new/code", "/", "Home"],
    ["/new/code/about", "/about", "About"],
    ["/new/code/projects/gads?from=x#top", "/projects/gads?from=x#top", "Case study"],
  ])("%s moves to %s", async (from, to, name) => {
    await openAt(from);
    expect(await screen.findByRole("heading", { name })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe(to);
  });

  it("lets search engines index the site (no site-wide noindex)", async () => {
    await openAt("/");
    await screen.findByRole("heading", { name: "Home" });
    // Helmet writes the head after a frame.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });

  it("serves the design previews while developing", async () => {
    await openAt("/new/pay-preview");
    expect(await screen.findByRole("heading", { name: "Design preview" })).toBeInTheDocument();
  });

  it("keeps the design previews out of a production build", async () => {
    vi.stubEnv("DEV", false);
    vi.resetModules();
    const prod = (await import("./RedesignApp")).default;
    await openAt("/new/pay-preview", prod);
    expect(await screen.findByRole("heading", { name: "Not found" })).toBeInTheDocument();
  });

  it.each(["/kind-words-preview", "/new", "/new/share-card"])(
    "answers %s with the 404 in a production build",
    async (path) => {
      vi.stubEnv("DEV", false);
      vi.resetModules();
      const prod = (await import("./RedesignApp")).default;
      await openAt(path, prod);
      expect(await screen.findByRole("heading", { name: "Not found" })).toBeInTheDocument();
    },
  );

  it("loads the links page only on /links, not with every page", () => {
    const source = readFileSync(resolve(process.cwd(), "src/redesign/RedesignApp.tsx"), "utf8");
    expect(source).not.toMatch(/^import\s+\w+\s+from\s+"\.\/links\/LinksPage";?$/m);
    expect(source).toMatch(/import\("\.\/links\/LinksPage"\)/);
  });

  // Page views on any other address are recorded as the 404.
  it.each(TRACKED_ROUTES)("opens a page, not the 404, at the tracked route %s", async (route) => {
    await openAt(route.replace(":slug", "a-slug"));
    expect(await screen.findByRole("heading")).not.toHaveTextContent("Not found");
  });
});

// Where Azure sends old addresses (public/staticwebapp.config.json) and what
// the sitemap tells search engines: each must land on a page, never the 404.
const publicFile = (name: string) => readFileSync(resolve(process.cwd(), "public", name), "utf8");
const swaRoutes = (
  JSON.parse(publicFile("staticwebapp.config.json")) as {
    routes: { route: string; redirect?: string }[];
  }
).routes;
const redirectTargets = [
  ...new Set(
    swaRoutes.flatMap((r) => (r.redirect && r.redirect.startsWith("/") ? [r.redirect] : [])),
  ),
];
const sitemapPaths = [...publicFile("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (m) => new URL(m[1]).pathname,
);

describe("RedesignApp at the addresses Azure and the sitemap point to", () => {
  it("has redirect targets and sitemap paths to check", () => {
    expect(redirectTargets.length).toBeGreaterThan(0);
    expect(sitemapPaths.length).toBeGreaterThan(0);
  });

  it.each(redirectTargets)("opens a page, not the 404, at the redirect target %s", async (path) => {
    await openAt(path);
    expect(await screen.findByRole("heading")).not.toHaveTextContent("Not found");
    expect(screen.getByTestId("where").textContent).toBe(path);
  });

  it.each(sitemapPaths)("opens a page, not the 404, at the sitemap path %s", async (path) => {
    await openAt(path);
    expect(await screen.findByRole("heading")).not.toHaveTextContent("Not found");
    expect(screen.getByTestId("where").textContent).toBe(path);
  });
});
