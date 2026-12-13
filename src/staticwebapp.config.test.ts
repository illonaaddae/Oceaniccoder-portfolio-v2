import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CASES, SITE_URL } from "./redesign/seo";
import { TRACKED_ROUTES } from "./utils/analytics/routes";

// What Azure Static Web Apps serves before the app runs: who may call the
// admin APIs, which old addresses move where, and what the crawlers are told.

interface SwaRoute {
  route: string;
  redirect?: string;
  statusCode?: number;
  allowedRoles?: string[];
  rewrite?: string;
}

interface SwaConfig {
  auth: {
    rolesSource: string;
    identityProviders: Record<string, { registration: Record<string, string> }>;
  };
  routes: SwaRoute[];
  navigationFallback: { rewrite: string; exclude: string[] };
  globalHeaders: Record<string, string>;
}

const read = (file: string) => readFileSync(resolve(process.cwd(), "public", file), "utf8");
const raw = read("staticwebapp.config.json");
const config = JSON.parse(raw) as SwaConfig;
const robots = read("robots.txt");
const disallowed = [...robots.matchAll(/^Disallow:\s*(\S+)/gm)].map((m) => m[1]);

const routeEntry = (route: string) => config.routes.find((r) => r.route === route);

/** Whether a path is one of the site's pages (the same list analytics uses). */
function isServed(path: string): boolean {
  const parts = path.split("/");
  return TRACKED_ROUTES.some((route) => {
    const segs = route.split("/");
    return (
      segs.length === parts.length &&
      segs.every((seg, i) => (seg.startsWith(":") ? parts[i] !== "" : seg === parts[i]))
    );
  });
}

const OLD_PROJECT_SLUGS = [
  "character-counter-app",
  "oceaniccoder-portfolio-v1-",
  "note-taking-web-app",
  "jammming-spotify-playlist-creator",
  "kanban-task-management-web-app",
  "gift-genie---ai-powered-gift-recommendation-app",
  "jobseeker-autonomous-job-application-engin",
  "e-commerce-platform",
  "image-recognition-app",
  "omnifood-website",
  "portfolio-website-v2.0",
  "sakama-petroleum",
  "weather-forecast-app",
];

const REDIRECTS: [string, string][] = [
  ["/services", "/brief"],
  ["/inquiry", "/brief"],
  ["/contact", "/hello"],
  ["/booking", "/book"],
  ["/skills", "/"],
  [
    "/projects/craigtec-engineering-a-client-website-and-business-dashboard-for-an-electrical-firm-serving-ghanaians-abroad",
    "/projects/craigtec-engineering",
  ],
  ["/projects/wittys-bite-office-lunch-ordering-for-a-one-person-kitchen", "/projects/wittys-bite"],
  ...OLD_PROJECT_SLUGS.map((slug): [string, string] => [`/projects/${slug}`, "/projects"]),
];

describe("staticwebapp.config.json auth", () => {
  it("takes roles from /api/get-roles with GitHub sign-in", () => {
    expect(config.auth.rolesSource).toBe("/api/get-roles");
    expect(config.auth.identityProviders.github?.registration).toEqual({
      clientIdSettingName: "GITHUB_CLIENT_ID",
      clientSecretSettingName: "GITHUB_CLIENT_SECRET",
    });
  });

  it.each(["/api/manage/*", "/api/finance*", "/api/cv*"])(
    "lets only the admin role call %s",
    (route) => {
      expect(routeEntry(route)?.allowedRoles).toEqual(["admin"]);
    },
  );

  it("never grants the anonymous role", () => {
    expect(raw).not.toMatch(/anonymous/i);
  });
});

describe("staticwebapp.config.json routes", () => {
  it("sends /cv to the published CV before any other rule", () => {
    expect(config.routes[0]).toEqual({
      route: "/cv",
      redirect: "https://oceaniccodermedia.blob.core.windows.net/cv-public/illona-addae-cv.pdf",
      statusCode: 302,
    });
  });

  it.each(REDIRECTS)("moves %s to %s", (from, to) => {
    expect(routeEntry(from)).toEqual({ route: from, redirect: to, statusCode: 302 });
  });

  it("has no redirect the map above doesn't know about", () => {
    const known = new Set(["/cv", ...REDIRECTS.map(([from]) => from)]);
    const redirects = config.routes.filter((r) => r.redirect).map((r) => r.route);
    expect(redirects.filter((r) => !known.has(r))).toEqual([]);
  });

  it("redirects every page with a temporary 302", () => {
    const redirects = config.routes.filter((r) => r.redirect);
    expect(redirects.length).toBeGreaterThan(0);
    for (const r of redirects) expect(r.statusCode, r.route).toBe(302);
  });

  it("sends each redirect to a page the site serves", () => {
    for (const [, to] of REDIRECTS) expect(isServed(to), to).toBe(true);
    for (const [, to] of REDIRECTS) {
      const slug = to.match(/^\/projects\/(.+)$/)?.[1];
      if (slug) expect(Object.keys(CASES), to).toContain(slug);
    }
  });

  it("lists each route once", () => {
    const routes = config.routes.map((r) => r.route.toLowerCase());
    expect(routes.filter((r, i) => routes.indexOf(r) !== i)).toEqual([]);
  });

  it("falls back to /index.html for app addresses but not for files", () => {
    expect(config.navigationFallback).toEqual({
      rewrite: "/index.html",
      exclude: [
        "/assets/*.js",
        "/assets/*.css",
        "/assets/*.map",
        "/images/*",
        "/*.ico",
        "/*.png",
        "/*.webp",
        "/*.json",
        "/*.txt",
        "/.well-known/*",
      ],
    });
  });

  it("refuses to be framed by any site", () => {
    expect(config.globalHeaders["X-Frame-Options"]).toBe("DENY");
    expect(config.globalHeaders["Content-Security-Policy"]).toMatch(/frame-ancestors 'none'/);
  });
});

describe("sitemap.xml", () => {
  const locs = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const paths = locs.map((loc) => new URL(loc).pathname);

  it("lists only addresses on the site", () => {
    expect(locs.length).toBeGreaterThan(0);
    for (const loc of locs) expect(loc.startsWith(`${SITE_URL}/`), loc).toBe(true);
  });

  it("lists each address once", () => {
    expect(paths.filter((p, i) => paths.indexOf(p) !== i)).toEqual([]);
  });

  it("lists only pages the site serves, never a redirect or a crawler-blocked path", () => {
    const redirected = new Set(config.routes.filter((r) => r.redirect).map((r) => r.route));
    for (const path of paths) {
      expect(isServed(path), path).toBe(true);
      expect(redirected.has(path), path).toBe(false);
      expect(
        disallowed.some((d) => path.startsWith(d)),
        path,
      ).toBe(false);
    }
  });

  it("lists only case studies that exist", () => {
    const slugs = paths.map((p) => p.match(/^\/projects\/(.+)$/)?.[1]).filter(Boolean);
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) expect(Object.keys(CASES)).toContain(slug);
  });
});

describe("robots.txt", () => {
  it.each(["/q/", "/pay/", "/plan/", "/receipt/", "/admin", "/dashboard"])(
    "keeps crawlers out of %s",
    (path) => {
      expect(disallowed).toContain(path);
    },
  );

  it("points crawlers at the sitemap", () => {
    expect(robots).toMatch(/^Sitemap: https:\/\/oceaniccoder\.dev\/sitemap\.xml$/m);
  });
});
