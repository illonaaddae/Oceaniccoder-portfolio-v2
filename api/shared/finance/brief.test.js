import { describe, expect, it, vi } from "vitest";
import {
  briefConfig,
  briefFacts,
  buildBriefRequest,
  requestBrief,
  checkBrief,
  GEMINI_BASE,
} from "./brief.js";

const stamp = { scope: "me", createdAt: "2026-11-01", updatedAt: "2026-11-01" };
const fund = (id, name, group, f = {}) => ({
  ...stamp,
  id,
  kind: "fund",
  name,
  group,
  targetMinor: 0,
  targetDate: "",
  monthlyMinor: 0,
  institution: "",
  notes: "",
  archived: false,
  sort: 0,
  items: [],
  ...f,
});
const txn = (id, type, date, amountMinor, f = {}) => ({
  ...stamp,
  id,
  kind: "txn",
  type,
  date,
  amountMinor,
  fundId: "",
  toFundId: "",
  category: "",
  note: "",
  ...f,
});

// A ledger full of private details that must never reach the AI.
const profile = {
  ...stamp,
  id: "profile",
  kind: "profile",
  salaries: [{ from: "2026-01", amountMinor: 900000 }],
  payday: 25,
  savingsSharePct: 10,
  emergencyMonths: 3,
  shortTermSharePct: 40,
  startTransportMinor: 60000,
  startUpkeepMinor: 150000,
  transportCategory: "Trotro to Achimota",
  rentFundId: "rent",
  shortTermFundId: "st",
  longTermFundId: "lt",
};
const data = {
  funds: [
    fund("rent", "Rent for Madam Esi's flat", "rent", {
      targetMinor: 1080000,
      targetDate: "2027-03-01",
      institution: "Achieve DigiSave",
      notes: "landlord wants cash",
    }),
    fund("em", "Emergency at Fidelity", "emergency"),
    fund("st", "DigiSave Plus pot", "wealth", { notes: "locked goal" }),
    fund("lt", "T-bills with Databank", "wealth"),
  ],
  txns: [
    txn("t1", "opening", "2026-11-01", 300000, { fundId: "rent", note: "from AmaliTech bonus" }),
    txn("t2", "expense", "2026-11-03", 5000, { category: "Trotro to Achimota", note: "Kaneshie" }),
    txn("t3", "deposit", "2026-11-25", 20000, { fundId: "st", note: "payday" }),
  ],
  budgets: [],
  expected: [
    {
      ...stamp,
      id: "e1",
      kind: "expected",
      source: "West Africa Wander · Q-2026-0003 Balance",
      amountMinor: 400000,
      expectedDate: "2026-12-20",
      note: "Kojo said Friday",
      depositFundId: "rent",
      status: "expected",
      receivedTxnIds: [],
      currency: "GHS",
      foreignMinor: null,
      sitePaidOn: "",
      linkKey: "stage:q3:balance",
      link: { type: "stage", quoteId: "q3", stageId: "balance", quoteNumber: "Q-2026-0003" },
    },
  ],
  plans: [],
  rates: [],
};

const allow = [
  {
    id: "sec-databank",
    name: "Databank Asset Management Services Limited",
    regulator: "SEC",
    kinds: ["unit_trust", "mutual_fund", "money_market"],
    url: "https://databankgroup.com",
  },
  {
    id: "bog-treasury",
    name: "Bank of Ghana (Government of Ghana securities)",
    regulator: "BoG",
    kinds: ["tbill", "bond"],
    url: "https://www.bog.gov.gh",
  },
];

describe("briefConfig", () => {
  it("is on with the Gemini key, three a month by default, and off with FINANCE_AI=off", () => {
    expect(briefConfig({ CV_AI_API_KEY: "k" })).toEqual({
      enabled: true,
      off: false,
      apiKey: "k",
      model: "gemini-3.8-flash",
      cap: 3,
    });
    expect(briefConfig({ CV_AI_API_KEY: "k", FINANCE_AI: "off" })).toMatchObject({
      enabled: false,
      off: true,
    });
    expect(briefConfig({})).toMatchObject({ enabled: false, off: false });
    expect(
      briefConfig({ CV_AI_API_KEY: "k", FINANCE_AI_MODEL: "m", FINANCE_BRIEF_MONTHLY_CAP: "5" }),
    ).toMatchObject({ model: "m", cap: 5 });
    for (const bad of ["0", "-1", "two", "1.5"])
      expect(briefConfig({ CV_AI_API_KEY: "k", FINANCE_BRIEF_MONTHLY_CAP: bad }).cap).toBe(3);
  });
});

describe("briefFacts", () => {
  const facts = briefFacts({ data, profile, today: "2026-11-25" });

  it("carries the month's amounts in cedis", () => {
    expect(facts.month).toBe("2026-11");
    expect(facts.salaryCedis).toBe(9000);
    expect(facts.split.map((l) => l.line)).toEqual([
      "rent",
      "transport",
      "upkeep",
      "savings",
      "shortTerm",
      "longTerm",
    ]);
    expect(facts.pots.shortTerm).toEqual({
      thisPaydayCedis: expect.any(Number),
      balanceCedis: 200,
    });
    expect(facts.rent).toMatchObject({ stillNeededCedis: 3800, atRisk: expect.any(Boolean) });
    expect(facts.emergency).toEqual({ balanceCedis: 0, goalCedis: expect.any(Number) });
  });

  it("carries no names, notes, institutions, clients, quotes or categories", () => {
    const sent = JSON.stringify(facts);
    for (const secret of [
      "Madam Esi",
      "landlord",
      "Achieve",
      "DigiSave",
      "Fidelity",
      "Databank",
      "locked goal",
      "AmaliTech",
      "Trotro",
      "Achimota",
      "Kaneshie",
      "West Africa Wander",
      "Q-2026-0003",
      "Kojo",
      "q3",
    ])
      expect(sent).not.toContain(secret);
  });
});

describe("buildBriefRequest", () => {
  const body = buildBriefRequest(
    briefFacts({ data, profile, today: "2026-11-25" }),
    allow,
    "2026-11-25",
  );

  it("asks with Google Search and for JSON in the brief's shape", () => {
    expect(body.tools).toEqual([{ googleSearch: {} }]);
    const { mimeType, schema } = body.generationConfig.responseFormat.text;
    expect(mimeType).toBe("APPLICATION_JSON");
    expect(schema.required).toEqual(["split", "pots", "learn", "cedi"]);
  });

  it("names only the allow-list's institutions, by id, and today's date", () => {
    const text = JSON.stringify(body.contents);
    expect(text).toContain("sec-databank");
    expect(text).toContain("bog-treasury");
    expect(text).toContain("2026-11-25");
    expect(text).not.toContain("Madam Esi");
  });
});

describe("requestBrief", () => {
  const config = briefConfig({ CV_AI_API_KEY: "secret-key" });
  const answer = (json, grounding = {}) => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        {
          content: { parts: [{ text: "thinking", thought: true }, { text: JSON.stringify(json) }] },
          groundingMetadata: grounding,
        },
      ],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
    }),
  });

  it("sends the key in a header, never the URL, and returns the answer and its sources", async () => {
    const fetch = vi.fn(async () =>
      answer(
        { split: "s" },
        {
          groundingChunks: [
            { web: { uri: "https://vertexaisearch.cloud.google.com/x", title: "bog.gov.gh" } },
            { web: { uri: "javascript:alert(1)", title: "bad" } },
          ],
          searchEntryPoint: { renderedContent: "<div>chips</div>" },
        },
      ),
    );
    const out = await requestBrief({ config, fetch, body: { contents: [] } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${GEMINI_BASE}models/gemini-3.8-flash:generateContent`);
    expect(url).not.toContain("secret-key");
    expect(init.headers["x-goog-api-key"]).toBe("secret-key");
    expect(out.json).toEqual({ split: "s" });
    expect(out.grounding).toEqual({
      chunks: [{ title: "bog.gov.gh", uri: "https://vertexaisearch.cloud.google.com/x" }],
      suggestionsHtml: "<div>chips</div>",
    });
    expect(out.usage).toEqual({ promptTokenCount: 10, candidatesTokenCount: 20 });
  });

  it("turns the service's refusals into errors she can act on", async () => {
    const status = (s) => async () => ({ ok: false, status: s, json: async () => ({}) });
    await expect(requestBrief({ config, fetch: status(429), body: {} })).rejects.toMatchObject({
      status: 503,
    });
    await expect(requestBrief({ config, fetch: status(401), body: {} })).rejects.toMatchObject({
      status: 502,
      message: expect.stringContaining("CV_AI_API_KEY"),
    });
    await expect(requestBrief({ config, fetch: status(500), body: {} })).rejects.toMatchObject({
      status: 502,
    });
    // Gemini's own status and message are kept for the log, never the key.
    const refused = async () => ({
      ok: false,
      status: 400,
      text: async () => '{"error":{"message":"Unknown name responseFormat"}}',
    });
    const err = await requestBrief({ config, fetch: refused, body: {} }).catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.detail).toContain("400");
    expect(err.detail).toContain("Unknown name responseFormat");
    expect(err.detail).not.toContain("secret-key");
    const hanging = (_u, { signal }) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("x"))));
    await expect(
      requestBrief({ config, fetch: hanging, body: {}, deadlineMs: 10 }),
    ).rejects.toMatchObject({ status: 503 });
    const notJson = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "Sorry, no." }] } }] }),
    });
    await expect(requestBrief({ config, fetch: notJson, body: {} })).rejects.toMatchObject({
      status: 502,
    });
  });
});

describe("checkBrief", () => {
  const option = (f = {}) => ({
    institutionId: "sec-databank",
    product: "Databank Money Market Fund",
    kind: "money_market",
    ratePct: 24.5,
    rateAsOf: "2026-11-20",
    sourceUrl: "https://databankgroup.com/mfund",
    providerUrl: "https://databankgroup.com",
    fit: "Easy to withdraw, fits short-term money.",
    ...f,
  });
  const brief = (pots, f = {}) => ({
    split: "Rent first, then transport.",
    pots,
    learn: [{ title: "What is a T-bill?", url: "https://www.youtube.com/watch?v=abc" }],
    cedi: "The cedi held steady.",
    ...f,
  });

  it("keeps a checked option and names its institution and regulator", () => {
    const out = checkBrief(brief([{ pot: "shortTerm", options: [option()] }]), allow, "2026-11-25");
    expect(out.pots).toEqual([
      {
        pot: "shortTerm",
        options: [
          {
            ...option(),
            institutionName: "Databank Asset Management Services Limited",
            regulator: "SEC",
          },
        ],
      },
      { pot: "longTerm", options: [] },
    ]);
    expect(out.learn).toHaveLength(1);
    expect(out.cedi).toBe("The cedi held steady.");
  });

  it("links the provider to the institution's own listed site, never one the AI gives", () => {
    const out = checkBrief(
      brief([
        { pot: "shortTerm", options: [option({ providerUrl: "https://unlicensed-app.example" })] },
      ]),
      allow,
      "2026-11-25",
    );
    expect(out.pots[0].options[0].providerUrl).toBe("https://databankgroup.com");
  });

  it("drops links too long to be real", () => {
    const long = `https://x.com/${"a".repeat(2100)}`;
    const out = checkBrief(
      brief([{ pot: "shortTerm", options: [option({ sourceUrl: long })] }], {
        learn: [{ title: "t", url: long }],
      }),
      allow,
      "2026-11-25",
    );
    expect(out.pots[0].options).toEqual([]);
    expect(out.learn).toEqual([]);
  });

  it("drops options it can't stand behind", () => {
    const bad = [
      option({ institutionId: "made-up-bank" }),
      option({ institutionId: "Databank" }),
      // A product the institution isn't listed for.
      option({ kind: "tbill" }),
      option({ sourceUrl: "javascript:alert(1)" }),
      option({ sourceUrl: "http://databankgroup.com" }),
      option({ sourceUrl: "/relative" }),
      option({ rateAsOf: "" }),
      option({ rateAsOf: "last week" }),
      option({ rateAsOf: "2026-12-30" }),
      // Shaped like a date but not one: dropped, not a crash.
      option({ rateAsOf: "2026-12-00" }),
      option({ rateAsOf: "2026-13-01" }),
      option({ ratePct: "24%" }),
      option({ ratePct: -1 }),
      option({ ratePct: 250 }),
      option({ product: "" }),
    ];
    const out = checkBrief(brief([{ pot: "longTerm", options: bad }]), allow, "2026-11-25");
    expect(out.pots.find((p) => p.pot === "longTerm").options).toEqual([]);
  });

  it("keeps only https learning links, at most two", () => {
    const out = checkBrief(
      brief([], {
        learn: [
          { title: "a", url: "javascript:alert(1)" },
          { title: "b", url: "http://x.com" },
          { title: "c", url: "https://x.com/c" },
          { title: "d", url: "https://x.com/d" },
          { title: "e", url: "https://x.com/e" },
        ],
      }),
      allow,
      "2026-11-25",
    );
    expect(out.learn.map((l) => l.title)).toEqual(["c", "d"]);
  });

  it("caps long text and refuses an answer with no split", () => {
    const out = checkBrief(brief([], { split: "x".repeat(5000) }), allow, "2026-11-25");
    expect(out.split.length).toBeLessThanOrEqual(1200);
    for (const bad of [brief([], { split: "" }), brief([], { split: 3 }), null, [], "text"])
      expect(() => checkBrief(bad, allow, "2026-11-25")).toThrow();
  });
});
