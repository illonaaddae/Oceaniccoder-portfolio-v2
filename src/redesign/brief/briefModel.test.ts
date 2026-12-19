import { describe, expect, it } from "vitest";
import {
  INITIAL_BRIEF,
  buildInquiry,
  featuresFor,
  firstInvalid,
  splitBudget,
  validateBrief,
  type BriefForm,
} from "./briefModel";

const valid: BriefForm = {
  ...INITIAL_BRIEF,
  name: "Ada Lovelace",
  email: "ada@example.com",
  projectType: "Web Application",
  description: "A booking tool for a small clinic with reminders.",
};

describe("validateBrief", () => {
  it("passes a complete brief with consent", () => {
    expect(validateBrief(valid, true)).toEqual({});
  });

  it("asks for the required fields and consent", () => {
    const errors = validateBrief(INITIAL_BRIEF, false);
    expect(Object.keys(errors).sort()).toEqual(
      ["consent", "description", "email", "name", "projectType"].sort(),
    );
  });

  it("rejects a malformed email", () => {
    expect(validateBrief({ ...valid, email: "ada@" }, true).email).toBeTruthy();
  });

  it("needs a description of at least 20 characters", () => {
    expect(validateBrief({ ...valid, description: "Too short" }, true).description).toBeTruthy();
  });

  it("needs a name for the Other type", () => {
    const errors = validateBrief({ ...valid, projectType: "Other", otherProjectType: " " }, true);
    expect(errors.otherProjectType).toBeTruthy();
  });

  it("needs a number when Phone or WhatsApp is the preferred contact", () => {
    expect(validateBrief({ ...valid, preferredContact: "WhatsApp" }, true).phone).toBeTruthy();
    expect(
      validateBrief({ ...valid, preferredContact: "WhatsApp", phone: "+233 20 000 0000" }, true),
    ).toEqual({});
  });

  it("needs an extension when a domain is wanted", () => {
    expect(validateBrief({ ...valid, needsDomain: true }, true).domainExtension).toBeTruthy();
    expect(validateBrief({ ...valid, needsDomain: true, domainExtension: ".dev" }, true)).toEqual(
      {},
    );
  });
});

describe("firstInvalid", () => {
  it("follows the order of the page", () => {
    expect(firstInvalid({ consent: "x", email: "x", projectType: "x" })).toBe("projectType");
    expect(firstInvalid({ consent: "x", name: "x" })).toBe("name");
    expect(firstInvalid({ consent: "x", phone: "x" })).toBe("phone");
    expect(firstInvalid({})).toBeNull();
  });
});

describe("buildInquiry", () => {
  it("sends the same fields as the live inquiry form", () => {
    expect(buildInquiry(valid)).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
      phone: "",
      preferredContact: "Email",
      projectType: "Web Application",
      description: "A booking tool for a small clinic with reminders.",
      features: [],
      timeline: "",
      budgetRange: "",
      notes: "",
      status: "new",
    });
  });

  it("uses the typed name for Other and leaves out the helper field", () => {
    const out = buildInquiry({ ...valid, projectType: "Other", otherProjectType: " Kiosk app " });
    expect(out.projectType).toBe("Kiosk app");
    expect(out).not.toHaveProperty("otherProjectType");
  });

  it("only sends extras that were answered, and the extension only with a domain", () => {
    const out = buildInquiry({
      ...valid,
      hasLogo: false,
      needsDomain: false,
      domainExtension: ".io",
      needsHosting: true,
    });
    expect(out).toMatchObject({ hasLogo: false, needsDomain: false, needsHosting: true });
    expect(out).not.toHaveProperty("domainExtension");

    const withDomain = buildInquiry({ ...valid, needsDomain: true, domainExtension: ".dev" });
    expect(withDomain.domainExtension).toBe(".dev");
    expect(withDomain).not.toHaveProperty("hasLogo");
  });

  it("drops features that don't belong to the chosen type", () => {
    const out = buildInquiry({ ...valid, features: ["Admin Dashboard", "Shopping Cart"] });
    expect(out.features).toEqual(["Admin Dashboard"]);
  });
});

describe("featuresFor", () => {
  it("falls back to the Other list", () => {
    expect(featuresFor("")).toEqual(featuresFor("Other"));
  });
});

describe("splitBudget", () => {
  it("splits the cedi range from the dollar hint", () => {
    expect(splitBudget("GHS 5,000 - 10,000 (~$330 - $670)")).toEqual({
      main: "GHS 5,000 – 10,000",
      hint: "about $330 – $670",
    });
    expect(splitBudget("Not sure yet")).toEqual({ main: "Not sure yet", hint: "" });
  });
});
