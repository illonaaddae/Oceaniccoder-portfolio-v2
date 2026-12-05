// @vitest-environment node
// Made-up projects only.
import { describe, it, expect, vi } from "vitest";

const { aiConfig, buildMessages, parseDraft, createDrafter, DraftRejected } =
  await import("./draft.js");

const GOOD = {
  roleLine: "Personal project | Web app | Full-stack developer",
  bullets: [
    "Built a booking flow for clinic visits.",
    "Added reminders by text message.",
    "Tech stack: React, Node",
  ],
  warnings: [],
};

function reply(
  content,
  { status = 200, usage = { prompt_tokens: 120, completion_tokens: 80 } } = {},
) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ choices: [{ message: { content } }], usage }),
  };
}

const CONFIG = aiConfig({ CV_AI_API_KEY: "k" });
const SUBJECT = {
  kind: "site",
  title: "Clinic Scheduler",
  facts: { description: "Books visits." },
};

describe("aiConfig", () => {
  it("names the AI service from its address, for the import's privacy note", () => {
    expect(aiConfig({}).service).toBe("Google Gemini");
    expect(aiConfig({ CV_AI_BASE_URL: "https://api.openai.com/v1/" }).service).toBe("OpenAI");
    expect(aiConfig({ CV_AI_BASE_URL: "https://ai.example.com/v1" }).service).toBe(
      "ai.example.com",
    );
  });

  it("is off without a key", () => {
    expect(aiConfig({}).enabled).toBe(false);
  });

  it("defaults to Gemini's OpenAI-compatible API", () => {
    expect(CONFIG).toEqual({
      enabled: true,
      apiKey: "k",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
      model: "gemini-3.8-flash",
      reasoningEffort: "low",
      cap: 30,
      service: "Google Gemini",
    });
  });

  it("sends no reasoning effort when it is set to off or none, any case", () => {
    // Azure drops an empty setting, so "empty" can't be how it is turned off there.
    for (const value of ["off", "OFF", " none "])
      expect(
        aiConfig({ CV_AI_API_KEY: "k", CV_AI_REASONING_EFFORT: value }).reasoningEffort,
      ).toBeNull();
    expect(aiConfig({ CV_AI_API_KEY: "k", CV_AI_REASONING_EFFORT: "medium" }).reasoningEffort).toBe(
      "medium",
    );
  });

  it("takes overrides, adds the trailing slash, and keeps a sane cap", () => {
    const c = aiConfig({
      CV_AI_API_KEY: "k",
      CV_AI_BASE_URL: "https://api.example.com/v1",
      CV_AI_MODEL: "other",
      CV_AI_REASONING_EFFORT: "",
      CV_DRAFT_DAILY_CAP: "5",
    });
    expect(c.baseUrl).toBe("https://api.example.com/v1/");
    expect(c.model).toBe("other");
    expect(c.reasoningEffort).toBeNull();
    expect(c.cap).toBe(5);
    expect(aiConfig({ CV_AI_API_KEY: "k", CV_DRAFT_DAILY_CAP: "x" }).cap).toBe(30);
    expect(aiConfig({ CV_AI_API_KEY: "k", CV_DRAFT_DAILY_CAP: "0" }).cap).toBe(30);
  });
});

describe("parseDraft", () => {
  it("accepts one JSON object, bare or in a code fence", () => {
    expect(parseDraft(JSON.stringify(GOOD))).toEqual(GOOD);
    expect(parseDraft("```json\n" + JSON.stringify(GOOD) + "\n```")).toEqual(GOOD);
  });

  it("replaces em and en dashes and trims", () => {
    const out = parseDraft(
      JSON.stringify({
        ...GOOD,
        roleLine: " Project — Web app ",
        bullets: ["Built it – fast.", "Shipped it.", "Kept it."],
      }),
    );
    expect(out.roleLine).toBe("Project, Web app");
    expect(out.bullets[0]).toBe("Built it, fast.");
  });

  it.each([
    ["not JSON", "here you go"],
    ["prose before the object", "Sure! " + JSON.stringify(GOOD)],
    ["two bullets", JSON.stringify({ ...GOOD, bullets: ["a", "b"] })],
    ["six bullets", JSON.stringify({ ...GOOD, bullets: ["a", "b", "c", "d", "e", "f"] })],
    ["a long bullet", JSON.stringify({ ...GOOD, bullets: ["x".repeat(201), "b", "c"] })],
    ["an empty role line", JSON.stringify({ ...GOOD, roleLine: "  " })],
    ["a non-string bullet", JSON.stringify({ ...GOOD, bullets: [1, "b", "c"] })],
  ])("rejects %s", (_name, text) => {
    expect(() => parseDraft(text)).toThrow(DraftRejected);
  });

  it("keeps at most 5 warnings of at most 200 characters", () => {
    const out = parseDraft(
      JSON.stringify({ ...GOOD, warnings: ["w".repeat(300), "a", "b", "c", "d", "e"] }),
    );
    expect(out.warnings).toHaveLength(5);
    expect(out.warnings[0]).toHaveLength(200);
  });
});

describe("buildMessages", () => {
  it("asks for JSON, carries the examples and leaves contact fields out", () => {
    const messages = buildMessages({
      subject: {
        ...SUBJECT,
        facts: { ...SUBJECT.facts, email: "ama@example.com", phone: "+233 20", lines: ["x"] },
      },
      examples: [GOOD, { roleLine: "Second | Tool | Dev", bullets: ["Made a tool."] }, GOOD],
    });
    const system = messages.find((m) => m.role === "system").content;
    const all = messages.map((m) => m.content).join("\n");
    expect(system).toMatch(/JSON/);
    expect(all).toContain("Clinic Scheduler");
    expect(all).toContain("Second | Tool | Dev");
    expect(all).not.toContain("ama@example.com");
    expect(all).not.toContain("+233 20");
    expect(all).not.toMatch(/"lines"/);
  });

  it("keeps the facts under 12,000 characters", () => {
    const messages = buildMessages({
      subject: { ...SUBJECT, facts: { description: "y".repeat(20_000) } },
      examples: [],
    });
    const user = messages.filter((m) => m.role === "user").at(-1).content;
    expect(user.length).toBeLessThanOrEqual(12_000 + 400);
  });
});

describe("createDrafter", () => {
  const messages = buildMessages({ subject: SUBJECT, examples: [] });

  it("posts to chat/completions with the key, model, token cap and effort", async () => {
    const fetch = vi.fn(async () => reply(JSON.stringify(GOOD)));
    const draft = await createDrafter({ config: CONFIG, fetch })(messages);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer k");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      model: "gemini-3.8-flash",
      max_tokens: 4000,
      reasoning_effort: "low",
    });
    expect(body.messages).toEqual(messages);
    expect(draft).toMatchObject(GOOD);
    expect(draft.usage).toMatchObject({
      model: "gemini-3.8-flash",
      promptTokens: 120,
      completionTokens: 80,
      attempts: 1,
    });
  });

  it("sends no reasoning effort when it is turned off", async () => {
    const fetch = vi.fn(async () => reply(JSON.stringify(GOOD)));
    await createDrafter({ config: { ...CONFIG, reasoningEffort: null }, fetch })(messages);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).not.toHaveProperty("reasoning_effort");
  });

  it("asks once more when the answer can't be used", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply("not json"))
      .mockResolvedValueOnce(reply(JSON.stringify(GOOD)));
    const draft = await createDrafter({ config: CONFIG, fetch })(messages);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(draft.usage.attempts).toBe(2);
  });

  it("gives up after two unusable answers, a blank one included", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply("   ")).mockResolvedValueOnce(reply("nope"));
    await expect(createDrafter({ config: CONFIG, fetch })(messages)).rejects.toMatchObject({
      status: 502,
      message: "The AI's answer couldn't be used. Try again.",
    });
  });

  it.each([
    [429, 503, "The AI is busy or out of free requests for today. Try again later."],
    [401, 502, "The AI refused the key. Check CV_AI_API_KEY."],
    [403, 502, "The AI refused the key. Check CV_AI_API_KEY."],
    [500, 502, "The AI service had a problem. Try again."],
  ])("answers a %i with %i and doesn't retry", async (upstream, status, message) => {
    const fetch = vi.fn(async () => reply("", { status: upstream }));
    await expect(createDrafter({ config: CONFIG, fetch })(messages)).rejects.toMatchObject({
      status,
      message,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("answers 503 when the request fails or times out", async () => {
    const fetch = vi.fn(async () => {
      throw new DOMException("aborted", "AbortError");
    });
    await expect(createDrafter({ config: CONFIG, fetch })(messages)).rejects.toMatchObject({
      status: 503,
      message: "The AI didn't answer in time. Try again.",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("refuses without calling out when the AI is off", async () => {
    const fetch = vi.fn();
    await expect(createDrafter({ config: aiConfig({}), fetch })(messages)).rejects.toMatchObject({
      status: 503,
      message: "The AI isn't set up. Add CV_AI_API_KEY in Azure.",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
