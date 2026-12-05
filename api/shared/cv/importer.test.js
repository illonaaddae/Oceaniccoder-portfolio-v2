// @vitest-environment node
// Made-up people and places only.
import { describe, it, expect, vi } from "vitest";

const {
  splitContacts,
  buildImportMessages,
  parseImport,
  restoreBullets,
  createImporter,
  hasContact,
  ImportRejected,
} = await import("./importer.js");
const { aiConfig } = await import("./draft.js");

const CONFIG = aiConfig({ CV_AI_API_KEY: "k" });

const GOOD = {
  header: { name: "Ama Mensah", title: "Software Engineer", location: "Accra, Ghana" },
  education: [
    { org: "Coastal University", subtitle: "BSc Computer Science", period: "2019 – 2023" },
  ],
  experience: [
    {
      org: "Harbour Labs",
      title: "Engineer",
      period: "Nov 2025 – Present",
      roleLine: "",
      bullets: ["Built the booking flow — fast.", "Ran the 2019–2021 migration."],
    },
  ],
  projects: [{ title: "Clinic Scheduler", roleLine: "Personal project | Web app", bullets: ["B"] }],
  certifications: [{ title: "Cloud Basics", issuer: "Acme" }],
  awards: [{ title: "Best Project", year: "2024" }],
  coCurricular: [{ org: "Code Club", title: "Lead", bullets: ["Ran workshops."] }],
  skills: [{ label: "Languages", items: "TypeScript, Python" }],
  footnotes: ["*WASSCE: West African Senior School Certificate Examination"],
};

function reply(content, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 900, completion_tokens: 700 },
    }),
  };
}

const CV_TEXT = [
  "Ama Mensah",
  "Software Engineer",
  "Accra, Ghana",
  "+233 20 000 0000 | Ghanaian",
  "ama@example.com",
  "linkedin.com/in/ama-m",
  "https://github.com/ama-m",
  "mailto:ama@example.com",
  "EDUCATION",
  "Coastal University 2019 – 2023",
  "Skills: ASP.NET, Node.js",
].join("\n");

describe("splitContacts", () => {
  const out = splitContacts(CV_TEXT);

  it("takes lines with a phone number or email out as contact lines", () => {
    expect(out.lines).toEqual(["+233 20 000 0000 | Ghanaian", "ama@example.com"]);
    expect(out.text).not.toMatch(/233|ama@example\.com|linkedin|github|mailto/);
  });

  it("turns links into labelled links, adding https and dropping duplicates", () => {
    expect(out.links).toEqual([
      { label: "LinkedIn", url: "https://linkedin.com/in/ama-m" },
      { label: "GitHub", url: "https://github.com/ama-m" },
      { label: "Email", url: "mailto:ama@example.com" },
    ]);
  });

  it("keeps the other lines in order, years and tech names included", () => {
    expect(out.text).toBe(
      [
        "Ama Mensah",
        "Software Engineer",
        "Accra, Ghana",
        "EDUCATION",
        "Coastal University 2019 – 2023",
        "Skills: ASP.NET, Node.js",
      ].join("\n"),
    );
  });

  it("doesn't read part of an email address as a link", () => {
    const out = splitContacts("ama.mensah@example.com\nRest of the CV");
    expect(out.lines).toEqual(["ama.mensah@example.com"]);
    expect(out.links).toEqual([]);
  });

  it("reads 020 000 0000 as a phone number", () => {
    expect(splitContacts("Call 020 000 0000\nRest").lines).toEqual(["Call 020 000 0000"]);
  });
});

describe("hasContact", () => {
  it.each([
    "BSc Computer Science 2019 - 2023 (4 years)",
    "Sep 2020 - 2021 (12 months)",
    "09.2019 - 06.2023",
    "ISBN 978-3-16-148410-0",
    "Grew to 250 000 000 views",
  ])("doesn't read %s as a phone number", (text) => {
    expect(hasContact(text)).toBe(false);
  });

  it.each(["+233 20 000 0000", "020 000 0000", "(555) 123-4567", "555-123-4567"])(
    "reads %s as a phone number",
    (text) => {
      expect(hasContact(text)).toBe(true);
    },
  );
});

describe("splitContacts, real CVs", () => {
  it("keeps a degree line with a year range in the text", () => {
    const out = splitContacts("BSc Computer Science 2019 - 2023 (4 years)");
    expect(out.lines).toEqual([]);
    expect(out.text).toBe("BSc Computer Science 2019 - 2023 (4 years)");
  });

  it("turns http links into https and keeps one of each", () => {
    const out = splitContacts("www.linkedin.com/in/ama-m\nhttp://www.linkedin.com/in/ama-m");
    expect(out.links).toEqual([{ label: "LinkedIn", url: "https://www.linkedin.com/in/ama-m" }]);
  });

  it("leaves a tool name or project address inside a sentence alone", () => {
    const out = splitContacts("Skills: React, socket.io, Node.js\nBuilt it on myapp.vercel.app");
    expect(out.text).toBe("Skills: React, socket.io, Node.js\nBuilt it on myapp.vercel.app");
    expect(out.links).toEqual([]);
  });

  it("shortens a long contact line to 160 characters and drops overlong links", () => {
    const out = splitContacts(
      `+233 20 000 0000 | ${"Accra ".repeat(40)}\nhttps://example.com/${"x".repeat(320)}`,
    );
    expect(out.lines[0]).toHaveLength(160);
    expect(out.links).toEqual([]);
  });
});

describe("parseImport", () => {
  it("puts a value the AI split over lines back on one line", () => {
    const out = parseImport(
      JSON.stringify({ projects: [{ title: "P\tQ", bullets: ["Built it\nfast."] }] }),
    );
    expect(out.projects[0].fields.title).toBe("P Q");
    expect(out.projects[0].text.bullets).toEqual(["Built it fast."]);
  });

  it("accepts a fenced object and fills missing lists", () => {
    const out = parseImport("```json\n" + JSON.stringify({ header: { name: "Ama" } }) + "\n```");
    expect(out.header).toEqual({ name: "Ama", title: "", location: "" });
    expect(out.education).toEqual([]);
    expect(out.skills).toEqual([]);
  });

  it("keeps fields as written and tidies only prose", () => {
    const out = parseImport(JSON.stringify(GOOD));
    expect(out.experience[0].fields.period).toBe("Nov 2025 – Present");
    expect(out.education[0].fields.period).toBe("2019 – 2023");
    expect(out.experience[0].text.bullets).toEqual([
      "Built the booking flow, fast.",
      "Ran the 2019–2021 migration.",
    ]);
  });

  it("gives experience and projects text, and the other sections none", () => {
    const out = parseImport(JSON.stringify(GOOD));
    expect(out.projects[0].text).toEqual({
      roleLine: "Personal project | Web app",
      bullets: ["B"],
    });
    expect(out.education[0].text).toBeNull();
    expect(out.certifications[0].text).toBeNull();
  });

  it("keeps at most 6 bullets, drops empty ones and shortens long ones", () => {
    const bullets = ["", "x".repeat(400), "2", "3", "4", "5", "6", "7"];
    const out = parseImport(JSON.stringify({ projects: [{ title: "P", bullets }] }));
    const kept = out.projects[0].text.bullets;
    expect(kept).toHaveLength(6);
    expect(kept[0]).toHaveLength(300);
    expect(kept[0].endsWith("…")).toBe(true);
  });

  it("uses a project's subtitle as its role line when the AI gave none", () => {
    const out = parseImport(
      JSON.stringify({
        projects: [
          { title: "Craigtec", subtitle: "Client Project | Booking app", bullets: ["Built it."] },
          { title: "Ferry", subtitle: "Old line", roleLine: "Personal project", bullets: ["B."] },
        ],
      }),
    );
    expect(out.projects[0].text.roleLine).toBe("Client Project | Booking app");
    expect(out.projects[1].text.roleLine).toBe("Personal project");
  });

  it("drops fields a section doesn't have", () => {
    const out = parseImport(JSON.stringify({ certifications: [{ title: "C", gpa: "4.0" }] }));
    expect(out.certifications[0].fields).toEqual({ title: "C" });
  });

  it("rejects an answer that isn't JSON", () => {
    expect(() => parseImport("Here is the CV")).toThrow(ImportRejected);
  });

  it("drops an item without its name and keeps the rest", () => {
    const out = parseImport(
      JSON.stringify({
        education: [{ period: "x" }, { org: "Coastal University" }],
        projects: [{ bullets: ["b"] }],
        skills: [{ label: "L" }, { label: "Languages", items: "TypeScript" }],
        awards: [{ year: "2024" }],
      }),
    );
    expect(out.education.map((e) => e.fields.org)).toEqual(["Coastal University"]);
    expect(out.projects).toEqual([]);
    expect(out.skills).toEqual([{ label: "Languages", items: "TypeScript" }]);
    expect(out.awards).toEqual([]);
  });

  it("rejects a proposal that carries contact details", () => {
    for (const leak of ["Write to ama@example.com", "Call +233 20 000 0000"]) {
      const answer = JSON.stringify({ projects: [{ title: "P", bullets: [leak] }] });
      expect(() => parseImport(answer)).toThrow(ImportRejected);
    }
  });
});

describe("buildImportMessages", () => {
  it("asks for JSON and caps the text at 20,000 characters", () => {
    const messages = buildImportMessages("y".repeat(30_000));
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toMatch(/JSON/);
    const user = messages.at(-1).content;
    expect(user.length).toBeLessThanOrEqual(20_000 + 200);
  });

  it("sends none of the lines splitContacts took out", () => {
    const all = buildImportMessages(splitContacts(CV_TEXT).text)
      .map((m) => m.content)
      .join("\n");
    expect(all).not.toMatch(/233 20|ama@example\.com|github\.com\/ama/);
  });
});

describe("createImporter", () => {
  it("posts once with 12,000 max tokens and returns the proposal with its cost", async () => {
    const fetch = vi.fn(async () => reply(JSON.stringify(GOOD)));
    const out = await createImporter({ config: CONFIG, fetch })("CV text");
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({ model: CONFIG.model, max_tokens: 12000 });
    expect(out.header.name).toBe("Ama Mensah");
    expect(out.usage).toMatchObject({ promptTokens: 900, completionTokens: 700 });
  });

  it("never asks twice: a bad answer is a 502", async () => {
    const fetch = vi.fn(async () => reply("not json"));
    await expect(createImporter({ config: CONFIG, fetch })("CV")).rejects.toMatchObject({
      status: 502,
      message: "The AI's answer couldn't be used. Try again.",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("answers 503 when the deadline passes while the answer is still arriving", async () => {
    const fetch = vi.fn(async (_url, init) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((_resolve, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          ),
        ),
    }));
    await expect(
      createImporter({ config: CONFIG, fetch, deadlineMs: 20 })("CV"),
    ).rejects.toMatchObject({ status: 503, message: "The AI didn't answer in time. Try again." });
  });

  it("refuses without calling out when the AI is off", async () => {
    const fetch = vi.fn();
    await expect(createImporter({ config: aiConfig({}), fetch })("CV")).rejects.toMatchObject({
      status: 503,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("restoreBullets", () => {
  const CV = [
    "PROJECTS",
    "Office Management System (OMS) November 2025 – October 2026",
    "AmaliTech (National Service) | Enterprise Workplace Platform | Frontend Engineer",
    "• Built attendance views for employees, managers, and HR, plus interactive floor plans with seat availability,",
    "booking, and floor and zone configuration.",
    "• Delivered remote-day and out-of-office request flows with recurring schedules, allowance tracking, overlap",
    "validation, delegation, and manager approvals.",
    "• Built an in-app notifications inbox and role-gated user management.",
    "• Added German and French localization with CI checks for translation-key parity.",
    "Craigtec Engineering 2026",
    "• Built a booking app.",
  ].join("\n");
  const proposal = (bullets) => ({
    experience: [],
    projects: [
      {
        fields: { title: "Office Management System (OMS)" },
        text: { roleLine: "AmaliTech", bullets },
      },
    ],
  });

  it("puts back the CV's own bullets when the AI dropped some, joining wrapped lines", () => {
    const out = restoreBullets(proposal(["Built attendance views."]), CV);
    expect(out.projects[0].text.bullets).toEqual([
      "Built attendance views for employees, managers, and HR, plus interactive floor plans with seat availability, booking, and floor and zone configuration.",
      "Delivered remote-day and out-of-office request flows with recurring schedules, allowance tracking, overlap validation, delegation, and manager approvals.",
      "Built an in-app notifications inbox and role-gated user management.",
      "Added German and French localization with CI checks for translation-key parity.",
    ]);
  });

  it("prefers the CV's own wording even when the AI returned as many points", () => {
    const four = ["A.", "B.", "C.", "D."];
    const out = restoreBullets(proposal(four), CV).projects[0].text.bullets;
    expect(out[2]).toBe("Built an in-app notifications inbox and role-gated user management.");
  });

  it("doesn't pull the next item's heading into a point without a full stop", () => {
    const text = [
      "Ferry Times 2025",
      "• Built it with React and Node.js",
      "Craigtec Engineering 2026",
      "• Built a booking app.",
    ].join("\n");
    const p = {
      experience: [],
      projects: [
        { fields: { title: "Ferry Times" }, text: null },
        { fields: { title: "Craigtec Engineering" }, text: null },
      ],
    };
    const out = restoreBullets(p, text);
    expect(out.projects[0].text.bullets).toEqual(["Built it with React and Node.js"]);
    expect(out.projects[1].text.bullets).toEqual(["Built a booking app."]);
  });

  it("joins a wrapped line that starts with a capital", () => {
    const text = ["Ferry 2025", "• Built features with REST", "API integrations and tests."].join(
      "\n",
    );
    const p = { experience: [], projects: [{ fields: { title: "Ferry" }, text: null }] };
    expect(restoreBullets(p, text).projects[0].text.bullets).toEqual([
      "Built features with REST API integrations and tests.",
    ]);
  });

  it("keeps a sentence that wraps onto a new line, and stops at a dated heading", () => {
    const text = [
      "West Africa Wander 2026",
      "• Building the booking flow with Next.js and Appwrite.",
      "Implemented Paystack integration for staged payments.",
      "Volunteer Tutor, Accra June – August 2023",
      "• Taught maths.",
    ].join("\n");
    const p = {
      experience: [],
      projects: [{ fields: { title: "West Africa Wander" }, text: null }],
    };
    expect(restoreBullets(p, text).projects[0].text.bullets).toEqual([
      "Building the booking flow with Next.js and Appwrite. Implemented Paystack integration for staged payments.",
    ]);
  });

  it("matches the whole title, not a longer one that starts the same", () => {
    const text = ["OMS Mobile 2026", "• Mobile point.", "OMS 2025", "• Web point."].join("\n");
    const p = {
      experience: [],
      projects: [
        { fields: { title: "OMS" }, text: null },
        { fields: { title: "OMS Mobile" }, text: null },
      ],
    };
    const out = restoreBullets(p, text);
    expect(out.projects[0].text.bullets).toEqual(["Web point."]);
    expect(out.projects[1].text.bullets).toEqual(["Mobile point."]);
  });

  it("gives two jobs at one company their own points, and skips a project's role line", () => {
    const text = [
      "PROJECTS",
      "Office Management System 2025",
      "AmaliTech (National Service) | Platform | Frontend Engineer",
      "• Project point.",
      "EXPERIENCE",
      "AmaliTech – Accra 2025",
      "• Second job point.",
      "AmaliTech – Accra 2023",
      "• First job point.",
    ].join("\n");
    const p = {
      experience: [
        { fields: { org: "AmaliTech" }, text: null },
        { fields: { org: "AmaliTech" }, text: null },
      ],
      projects: [],
    };
    const out = restoreBullets(p, text);
    expect(out.experience[0].text.bullets).toEqual(["Second job point."]);
    expect(out.experience[1].text.bullets).toEqual(["First job point."]);
  });

  it("doesn't take the next item's points for an item with none", () => {
    const text = ["Ferry 2025", "Craigtec Engineering 2026", "• Craigtec point."].join("\n");
    const p = {
      experience: [],
      projects: [
        { fields: { title: "Ferry" }, text: null },
        { fields: { title: "Craigtec Engineering" }, text: null },
      ],
    };
    const out = restoreBullets(p, text);
    expect(out.projects[0].text).toBeNull();
    expect(out.projects[1].text.bullets).toEqual(["Craigtec point."]);
  });

  it("reads only bullet marks as points, not a line starting with a dash", () => {
    const text = ["Ferry 2025", "• Built a data", "- driven dashboard."].join("\n");
    const p = { experience: [], projects: [{ fields: { title: "Ferry" }, text: null }] };
    expect(restoreBullets(p, text).projects[0].text.bullets).toEqual([
      "Built a data - driven dashboard.",
    ]);
  });

  it("leaves an item alone when its title isn't in the text", () => {
    const p = proposal(["Only one."]);
    p.projects[0].fields.title = "Ferry Times";
    expect(restoreBullets(p, CV).projects[0].text.bullets).toEqual(["Only one."]);
  });

  it("gives an item with no AI text the CV's bullets", () => {
    const p = proposal([]);
    p.projects[0].text = null;
    expect(restoreBullets(p, CV).projects[0].text).toEqual({
      roleLine: "",
      bullets: expect.arrayContaining([
        "Built an in-app notifications inbox and role-gated user management.",
      ]),
    });
  });
});
