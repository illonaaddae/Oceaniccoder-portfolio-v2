import { describe, expect, it, vi } from "vitest";
import {
  briefConfig,
  briefFacts,
  buildBriefRequest,
  requestBrief,
  checkBrief,
  OPENAI_RESPONSES,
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
  moneyPlans: [],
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
  it("is on with the OpenAI key, three a month by default, and off with FINANCE_AI=off", () => {
    expect(briefConfig({ OPENAI_API_KEY: "k" })).toEqual({
      enabled: true,
      off: false,
      apiKey: "k",
      model: "gpt-4.1-mini",
      cap: 3,
    });
    // The CV tab's Gemini key alone doesn't turn the brief on.
    expect(briefConfig({ CV_AI_API_KEY: "g" })).toMatchObject({ enabled: false, apiKey: "" });
    expect(briefConfig({ OPENAI_API_KEY: "k", FINANCE_AI: "off" })).toMatchObject({
      enabled: false,
      off: true,
    });
    expect(briefConfig({})).toMatchObject({ enabled: false, off: false });
    expect(
      briefConfig({ OPENAI_API_KEY: "k", FINANCE_AI_MODEL: "m", FINANCE_BRIEF_MONTHLY_CAP: "5" }),
    ).toMatchObject({ model: "m", cap: 5 });
    for (const bad of ["0", "-1", "two", "1.5"])
      expect(briefConfig({ OPENAI_API_KEY: "k", FINANCE_BRIEF_MONTHLY_CAP: bad }).cap).toBe(3);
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
    expect(facts.emergency).toEqual({
      balanceCedis: 0,
      goalCedis: expect.any(Number),
      monthsCovered: 0,
    });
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

  it("follows a monthly money plan, still without its pot names", () => {
    const pot = (id, name, role, monthlyMinor, fundId = "") => ({
      id,
      name,
      role,
      monthlyMinor,
      location: "bank",
      fundId,
      targetMinor: 0,
      dueDate: "",
      everyMonths: 0,
    });
    const moneyPlan = {
      ...stamp,
      id: "moneyplan-2026-11",
      kind: "moneyplan",
      startsOn: "2026-11",
      salaryMinor: 700000,
      pots: [
        pot("rent", "Madam Esi top-up", "rent", 200000, "rent"),
        pot("market", "Makola market", "upkeep", 300000),
        pot("invest", "Kojo's T-bills", "invest", 200000, "st"),
      ],
      raiseRule: { savingsPct: 50, livingPct: 30, personalPct: 20 },
      gigRule: { investPct: 70 },
    };
    const onPlan = briefFacts({
      data: { ...data, moneyPlans: [moneyPlan] },
      profile,
      today: "2026-11-25",
    });
    expect(onPlan.salaryCedis).toBe(7000);
    expect(onPlan.split).toEqual([
      { line: "rent", cedis: 2000 },
      { line: "upkeep", cedis: 3000 },
      { line: "shortTerm", cedis: 2000 },
      { line: "longTerm", cedis: 0 },
    ]);
    expect(onPlan.pots.shortTerm.thisPaydayCedis).toBe(2000);
    const sent = JSON.stringify(onPlan);
    for (const secret of ["Madam Esi", "Makola", "Kojo"]) expect(sent).not.toContain(secret);

    // Invest pots on other funds: their balances, not the profile's short-term fund.
    const elsewhere = briefFacts({
      data: {
        ...data,
        txns: [...data.txns, txn("t4", "deposit", "2026-11-25", 50000, { fundId: "lt" })],
        moneyPlans: [
          {
            ...moneyPlan,
            pots: [
              moneyPlan.pots[0],
              moneyPlan.pots[1],
              pot("bonds", "Bonds", "invest", 100000, "lt"),
              pot("more", "More bonds", "invest", 100000, "lt"),
            ],
          },
        ],
      },
      profile,
      today: "2026-11-25",
    });
    expect(elsewhere.pots.shortTerm).toEqual({ thisPaydayCedis: 2000, balanceCedis: 500 });
    expect(elsewhere.pots.longTerm.balanceCedis).toBe(500);
  });
});

describe("buildBriefRequest", () => {
  const body = buildBriefRequest(
    briefFacts({ data, profile, today: "2026-11-25" }),
    allow,
    "2026-11-25",
  );

  it("asks for the minimum as nullable fields the strict schema requires", () => {
    const item = body.text.format.schema.properties.pots.items.properties.options.items;
    expect(item.required).toEqual(expect.arrayContaining(["minimumGhs", "minimumSourceUrl"]));
    expect(item.properties.minimumGhs.type).toEqual(["number", "null"]);
    expect(item.properties.minimumSourceUrl.type).toEqual(["string", "null"]);
    expect(body.instructions).toContain("on the provider's own website");
  });

  it("asks with web search from Ghana and for strict JSON in the brief's shape", () => {
    expect(body.tools).toEqual([
      { type: "web_search", user_location: { type: "approximate", country: "GH" } },
    ]);
    const { type, strict, schema } = body.text.format;
    expect(type).toBe("json_schema");
    expect(strict).toBe(true);
    expect(schema.required).toEqual(["split", "pots", "learn", "cedi"]);
    expect(schema.additionalProperties).toBe(false);
    expect(body.store).toBe(false);
    expect(body.max_tool_calls).toBe(6);
  });

  it("names only the allow-list's institutions, by id, and today's date", () => {
    const text = JSON.stringify(body.input);
    expect(text).toContain("sec-databank");
    expect(text).toContain("bog-treasury");
    expect(text).toContain("2026-11-25");
    expect(text).not.toContain("Madam Esi");
    expect(body.instructions).toContain("not financial advice");
  });
});

describe("requestBrief", () => {
  const config = briefConfig({ OPENAI_API_KEY: "secret-key" });
  const message = (text, annotations = []) => ({
    type: "message",
    role: "assistant",
    content: [{ type: "output_text", text, annotations }],
  });
  const answer = (output, f = {}) => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: "completed",
      output,
      usage: { input_tokens: 10, output_tokens: 20 },
      ...f,
    }),
  });

  it("sends the key as a bearer token and returns the answer and its cited pages", async () => {
    const cite = (url, title) => ({
      type: "url_citation",
      url,
      title,
      start_index: 0,
      end_index: 1,
    });
    const fetch = vi.fn(async () =>
      answer([
        { type: "web_search_call", status: "completed", action: { type: "search" } },
        message(JSON.stringify({ split: "s" }), [
          cite("https://www.bog.gov.gh/rates", "Bank of Ghana rates"),
          cite("https://www.bog.gov.gh/rates", "Bank of Ghana rates"),
          cite("javascript:alert(1)", "bad"),
          cite("https://databankgroup.com/mfund", ""),
        ]),
      ]),
    );
    const out = await requestBrief({ config, fetch, body: { input: [] } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(OPENAI_RESPONSES);
    expect(url).not.toContain("secret-key");
    expect(init.headers.Authorization).toBe("Bearer secret-key");
    expect(JSON.parse(init.body)).toEqual({ input: [], model: "gpt-4.1-mini" });
    expect(out.json).toEqual({ split: "s" });
    expect(out.sources).toEqual([
      { title: "Bank of Ghana rates", uri: "https://www.bog.gov.gh/rates" },
      { title: "https://databankgroup.com/mfund", uri: "https://databankgroup.com/mfund" },
    ]);
    expect(out.usage).toEqual({ in: 10, out: 20 });
  });

  it("turns the service's refusals into errors she can act on", async () => {
    const status = (s) => async () => ({ ok: false, status: s, json: async () => ({}) });
    await expect(requestBrief({ config, fetch: status(429), body: {} })).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining("credit"),
    });
    await expect(requestBrief({ config, fetch: status(401), body: {} })).rejects.toMatchObject({
      status: 502,
      message: expect.stringContaining("OPENAI_API_KEY"),
    });
    await expect(requestBrief({ config, fetch: status(500), body: {} })).rejects.toMatchObject({
      status: 502,
    });
    // OpenAI's own status and message are kept for the log, never the key.
    const refused = async () => ({
      ok: false,
      status: 400,
      text: async () => '{"error":{"message":"Invalid schema for response_format"}}',
    });
    const err = await requestBrief({ config, fetch: refused, body: {} }).catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.detail).toContain("400");
    expect(err.detail).toContain("Invalid schema");
    expect(err.detail).not.toContain("secret-key");
    const hanging = (_u, { signal }) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("x"))));
    await expect(
      requestBrief({ config, fetch: hanging, body: {}, deadlineMs: 10 }),
    ).rejects.toMatchObject({ status: 503 });
  });

  it("refuses an answer that isn't the brief's JSON", async () => {
    const unusable = [
      answer([message("Sorry, no.")]),
      answer([{ type: "message", content: [{ type: "refusal", refusal: "I can't help." }] }]),
      answer([message('{"split":"cut')], { status: "incomplete" }),
      answer([]),
    ];
    for (const res of unusable)
      await expect(
        requestBrief({ config, fetch: async () => res, body: {} }),
      ).rejects.toMatchObject({ status: 502 });
    // Why it stopped goes to the log; the answer's own text never does.
    const cut = answer([message('{"split":"cut')], {
      status: "incomplete",
      incomplete_details: { reason: "max_output_tokens" },
    });
    const err = await requestBrief({ config, fetch: async () => cut, body: {} }).catch((e) => e);
    expect(err.detail).toBe("incomplete max_output_tokens");
    const refused = answer([
      { type: "message", content: [{ type: "refusal", refusal: "I can't help." }] },
    ]);
    const no = await requestBrief({ config, fetch: async () => refused, body: {} }).catch((e) => e);
    expect(no.detail).toBe("refused");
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

  const minimumOf = (f) =>
    checkBrief(brief([{ pot: "shortTerm", options: [option(f)] }]), allow, "2026-11-25").pots[0]
      .options[0];

  it("keeps a minimum found on the provider's own site", () => {
    expect(
      minimumOf({ minimumGhs: 1000, minimumSourceUrl: "https://databankgroup.com/mfund" }),
    ).toMatchObject({ minimumGhs: 1000, minimumSourceUrl: "https://databankgroup.com/mfund" });
    expect(
      minimumOf({ minimumGhs: 50, minimumSourceUrl: "https://www.databankgroup.com/funds/mfund" }),
    ).toMatchObject({ minimumGhs: 50 });
    expect(
      minimumOf({ minimumGhs: 50, minimumSourceUrl: "https://invest.databankgroup.com/start" }),
    ).toMatchObject({ minimumGhs: 50 });
  });

  it.each([
    ["https://databankgroup.com.evil.example/x", 1000],
    ["https://evil-databankgroup.com/x", 1000],
    ["https://blog.example.com/databank-minimum", 1000],
    ["http://databankgroup.com/x", 1000],
    ["not a url", 1000],
    ["https://databankgroup.com/x", 0],
    ["https://databankgroup.com/x", -5],
    ["https://databankgroup.com/x", 10_000_000],
    ["https://databankgroup.com/x", null],
    [null, 1000],
  ])("drops a minimum from %s of %s, keeping the option", (minimumSourceUrl, minimumGhs) => {
    const kept = minimumOf({ minimumGhs, minimumSourceUrl });
    expect(kept).toBeDefined();
    expect(kept).not.toHaveProperty("minimumGhs");
    expect(kept).not.toHaveProperty("minimumSourceUrl");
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
