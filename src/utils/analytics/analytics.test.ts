import { describe, it, expect, afterEach, vi } from "vitest";
import { trackingAllowed, optOutOfTracking, privacySignalSet } from "./consent";
import { normalisePath, isExcluded, NOT_FOUND_PATH, TRACKED_ROUTES } from "./routes";
import { classify, externalReferrerHost, parseUtm, type Utm } from "./channel";
import serverValidation from "../../../api/shared/analytics/validate.js";

const utm = (fields: Partial<Utm>): Utm => ({
  source: null,
  medium: null,
  campaign: null,
  ...fields,
});

describe("trackingAllowed", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const stubNavigator = (extra: Record<string, unknown>) =>
    vi.stubGlobal("navigator", { ...window.navigator, language: "en-GB", ...extra });

  it("is off unless the build enables it", () => {
    expect(trackingAllowed()).toBe(false);
    vi.stubEnv("VITE_ANALYTICS_ENABLED", "false");
    expect(trackingAllowed()).toBe(false);
    vi.stubEnv("VITE_ANALYTICS_ENABLED", "true");
    expect(trackingAllowed()).toBe(true);
  });

  it.each([
    ["Do Not Track", { doNotTrack: "1" }],
    ["Global Privacy Control", { globalPrivacyControl: true }],
    ["an automated browser", { webdriver: true }],
  ])("is off for %s", (_label, nav) => {
    vi.stubEnv("VITE_ANALYTICS_ENABLED", "true");
    stubNavigator(nav);
    expect(trackingAllowed()).toBe(false);
  });

  it("is off in the owner's browser once flagged", () => {
    vi.stubEnv("VITE_ANALYTICS_ENABLED", "true");
    optOutOfTracking();
    expect(localStorage.getItem("oc_notrack")).toBe("1");
    expect(trackingAllowed()).toBe(false);
  });

  it("leaves no flag behind when the build has analytics off", () => {
    optOutOfTracking();
    expect(localStorage.getItem("oc_notrack")).toBeNull();
  });

  it("survives blocked storage", () => {
    vi.stubEnv("VITE_ANALYTICS_ENABLED", "true");
    vi.spyOn(window.Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(() => optOutOfTracking()).not.toThrow();
    expect(trackingAllowed()).toBe(true);
  });
});

describe("privacySignalSet", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubNavigator = (extra: Record<string, unknown>) =>
    vi.stubGlobal("navigator", { ...window.navigator, ...extra });

  it("is off when the browser sends neither signal", () => {
    stubNavigator({ doNotTrack: null, globalPrivacyControl: undefined });
    expect(privacySignalSet()).toBe(false);
  });

  it.each([
    ["navigator.doNotTrack", { doNotTrack: "1" }],
    ["Global Privacy Control", { globalPrivacyControl: true }],
  ])("is on for %s", (_label, nav) => {
    stubNavigator(nav);
    expect(privacySignalSet()).toBe(true);
  });

  it("is on for the older window.doNotTrack", () => {
    vi.stubGlobal("doNotTrack", "1");
    expect(privacySignalSet()).toBe(true);
  });

  // Unlike trackingAllowed, it doesn't depend on the analytics build flag:
  // the blog and site counters run with analytics off too.
  it("doesn't depend on VITE_ANALYTICS_ENABLED", () => {
    stubNavigator({ doNotTrack: "1" });
    expect(import.meta.env.VITE_ANALYTICS_ENABLED).not.toBe("true");
    expect(privacySignalSet()).toBe(true);
  });
});

describe("normalisePath", () => {
  it.each([
    ["/", "/"],
    ["/about", "/about"],
    ["/about/", "/about"],
    ["/Blog/My-Post", "/blog/my-post"],
    ["/projects/craigtec?ref=x#top", "/projects/craigtec"],
    ["/no-such-page", NOT_FOUND_PATH],
    ["/blog/a/b", NOT_FOUND_PATH],
  ])("%s → %s", (input, expected) => {
    expect(normalisePath(input)).toBe(expected);
  });

  it.each([
    "/q/abc",
    "/q/abc/pay/stage-1",
    "/Q/ABC",
    "/pay/x",
    "/receipt/y",
    "/plan/q1",
    "/admin",
    "/admin/dashboard",
    "/dashboard",
  ])("never emits %s", (input) => {
    expect(isExcluded(input)).toBe(true);
    expect(normalisePath(input)).toBeNull();
  });

  it("drops paths outside the allowed characters or too long", () => {
    expect(normalisePath("/blog/hello.world")).toBeNull();
    expect(normalisePath(`/blog/${"a".repeat(150)}`)).toBeNull();
  });

  it("keeps public paths that merely contain an excluded word", () => {
    expect(normalisePath("/blog/q")).toBe("/blog/q");
    expect(normalisePath("/projects/pay-app")).toBe("/projects/pay-app");
  });

  // The site's pages (src/redesign/RedesignApp.tsx); RedesignApp.test.tsx checks
  // each one opens a page. Old addresses (/contact, /booking, /inquiry,
  // /services, /skills) are redirected before the app loads.
  it("tracks the site's pages", () => {
    expect([...TRACKED_ROUTES].sort()).toEqual(
      [
        "/",
        "/about",
        "/projects",
        "/projects/:slug",
        "/blog",
        "/blog/:slug",
        "/book",
        "/hello",
        "/brief",
        "/kind-words",
        "/privacy",
        "/maintenance-terms",
        "/links",
      ].sort(),
    );
  });

  // /api/visit only stores paths that fit its own copy of the list.
  it("uses the same route list as /api/visit", () => {
    expect(serverValidation.TRACKED_ROUTES).toEqual(TRACKED_ROUTES);
  });

  it("only emits paths /api/visit accepts", () => {
    const sid = "s_AAAAAAAAAAAAAAAAAAAAAA";
    for (const input of ["/", "/about/", "/Blog/My-Post", "/projects/x", "/nope", "/blog/a/b"]) {
      const path = normalisePath(input);
      const payload = { v: 1, sid, events: [{ t: "pv", path }] };
      expect(serverValidation.validatePayload(payload)).not.toBeNull();
    }
  });
});

describe("externalReferrerHost", () => {
  it.each([
    ["https://www.linkedin.com/feed/", "www.linkedin.com"],
    ["https://t.co/abc", "t.co"],
    ["https://oceaniccoder.dev/blog", null],
    ["https://www.oceaniccoder.dev/", null],
    ["android-app://com.google.android.gm/", null],
    ["", null],
    ["not a url", null],
  ])("%s → %s", (referrer, expected) => {
    expect(externalReferrerHost(referrer, "oceaniccoder.dev")).toBe(expected);
  });
});

describe("parseUtm", () => {
  it("reads, trims and lowercases source, medium and campaign", () => {
    expect(
      parseUtm("?utm_source=LinkedIn&utm_medium=%20social%20&utm_campaign=Oct%20Launch"),
    ).toEqual(utm({ source: "linkedin", medium: "social", campaign: "oct-launch" }));
  });

  it("ignores utm_term and utm_content", () => {
    expect(parseUtm("?utm_term=web+developer+accra&utm_content=ama@example.com")).toBeNull();
    expect(parseUtm("?utm_source=x&utm_term=secret")).toEqual(utm({ source: "x" }));
  });

  it("returns null without tags and caps long values", () => {
    expect(parseUtm("?ref=x")).toBeNull();
    expect(parseUtm("")).toBeNull();
    expect(parseUtm(`?utm_source=${"a".repeat(200)}`)?.source).toHaveLength(100);
  });

  it.each([
    ["an email", "?utm_source=ama%40example.com"],
    ["a phone number", "?utm_campaign=call-0244123456"],
    ["a long id", "?utm_medium=id1234567"],
    ["control characters", "?utm_source=a%00b"],
    ["other punctuation", "?utm_source=a%3Cb%3E"],
  ])("drops a value with %s", (_label, search) => {
    expect(parseUtm(search)).toBeNull();
  });

  it("keeps short numbers and campaign punctuation", () => {
    expect(parseUtm("?utm_campaign=q4_2026.v2+promo")?.campaign).toBe("q4_2026.v2-promo");
  });
});

describe("classify", () => {
  it.each([
    [{ refHost: null, utm: null }, "direct"],
    [{ refHost: "www.google.com", utm: null }, "search"],
    [{ refHost: "www.google.com.gh", utm: null }, "search"],
    [{ refHost: "duckduckgo.com", utm: null }, "search"],
    [{ refHost: "www.bing.com", utm: null }, "search"],
    [{ refHost: "www.linkedin.com", utm: null }, "social"],
    [{ refHost: "lnkd.in", utm: null }, "social"],
    [{ refHost: "t.co", utm: null }, "social"],
    [{ refHost: "mail.google.com", utm: null }, "email"],
    [{ refHost: "dev.to", utm: null }, "referral"],
    [{ refHost: null, utm: utm({ medium: "cpc" }) }, "paid"],
    [{ refHost: "www.google.com", utm: utm({ medium: "ppc" }) }, "paid"],
    [{ refHost: null, utm: utm({ medium: "newsletter" }) }, "email"],
    [{ refHost: null, utm: utm({ source: "linkedin" }) }, "social"],
    [{ refHost: null, utm: utm({ source: "partner-site" }) }, "direct"],
  ] as const)("%j → %s", (input, expected) => {
    expect(classify(input)).toBe(expected);
  });
});
