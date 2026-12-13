// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

const { createHandler, trimConversation } = await import("./index.js");

const NOW = Date.parse("2026-11-20T15:00:00.000Z");
const DAY = "2026-11-20";
const SITE = "https://oceaniccoder.dev";
const ENV = { OPENAI_API_KEY: "sk-test", CHAT_TOKEN_SECRET: "s".repeat(40) };

const notFound = () => Object.assign(new Error("not found"), { code: 404 });
const conflict = () => Object.assign(new Error("conflict"), { code: 409 });

// The daily counter docs, as Cosmos would hold them: atomic incr patches.
function fakeContainer() {
  const meta = new Map();
  return {
    meta,
    item: (id) => ({
      patch: async ([op]) => {
        const doc = meta.get(id);
        if (!doc) throw notFound();
        doc.n += op.value;
        return { resource: { ...doc } };
      },
    }),
    items: {
      create: async (doc) => {
        if (meta.has(doc.id)) throw conflict();
        meta.set(doc.id, { ...doc });
        return { resource: doc };
      },
    },
  };
}

function setup({ env = {}, container = fakeContainer(), turnstile = { ok: true } } = {}) {
  const verifyTurnstile = vi.fn(async () => turnstile);
  const callOpenAI = vi.fn(async () => ({
    status: 200,
    body: JSON.stringify({ choices: [{ message: { content: "Hello!" } }] }),
  }));
  let nowMs = NOW;
  // One log for every call, so a test can see what the handler logged over many requests.
  const log = Object.assign(vi.fn(), { error: vi.fn(), warn: vi.fn() });
  const handler = createHandler({
    env: { ...ENV, ...env },
    now: () => nowMs,
    verifyTurnstile,
    callOpenAI,
    container: () => container,
  });

  // SWA appends the real client and then its own internal hop.
  async function chat({ ip = "203.0.113.7", origin = SITE, method = "POST", body } = {}) {
    const context = { log };
    const headers = {
      "x-forwarded-for": `${ip.includes(":") ? `[${ip}]` : ip}:51234, [fd00::1]:443`,
    };
    if (origin) headers.origin = origin;
    await handler(context, {
      method,
      headers,
      body: body ?? { messages: [{ role: "user", content: "Hi" }], turnstileToken: "t" },
    });
    const { status, headers: resHeaders, body: raw } = context.res;
    return { status, headers: resHeaders, body: raw ? JSON.parse(raw) : null };
  }

  return { chat, verifyTurnstile, callOpenAI, container, log, advance: (ms) => (nowMs += ms) };
}

describe("chat origin", () => {
  it("gives a foreign Origin no CORS allowance and refuses it", async () => {
    const { chat, callOpenAI } = setup();
    const res = await chat({ origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(res.headers["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(callOpenAI).not.toHaveBeenCalled();

    const preflight = await chat({ origin: "https://evil.example", method: "OPTIONS" });
    expect(preflight.status).toBe(403);
    expect(preflight.headers["Access-Control-Allow-Origin"]).toBeUndefined();
  });

  it("echoes the site's own origin, never *", async () => {
    const { chat } = setup();
    const preflight = await chat({ method: "OPTIONS" });
    expect(preflight.status).toBe(204);
    expect(preflight.headers["Access-Control-Allow-Origin"]).toBe(SITE);
    const res = await chat();
    expect(res.status).toBe(200);
    expect(res.headers["Access-Control-Allow-Origin"]).toBe(SITE);
  });
});

describe("chat visitor check", () => {
  it("refuses a request with neither a Turnstile nor a chat token", async () => {
    const { chat, callOpenAI, verifyTurnstile } = setup();
    const res = await chat({ body: { messages: [{ role: "user", content: "Hi" }] } });
    expect(res.status).toBe(403);
    expect(verifyTurnstile).not.toHaveBeenCalled();
    expect(callOpenAI).not.toHaveBeenCalled();
  });

  it("refuses a failed Turnstile token", async () => {
    const { chat, callOpenAI } = setup({
      turnstile: { ok: false, status: 403, error: "The spam check failed." },
    });
    expect((await chat()).status).toBe(403);
    expect(callOpenAI).not.toHaveBeenCalled();
  });

  it("refuses a forged or tampered chat token", async () => {
    const { chat, callOpenAI } = setup();
    const forged = `${NOW + 60_000}.abc.${"x".repeat(32)}`;
    const res = await chat({
      body: { messages: [{ role: "user", content: "Hi" }], chatToken: forged },
    });
    expect(res.status).toBe(403);
    expect(callOpenAI).not.toHaveBeenCalled();
  });

  it("issues a chat token after Turnstile that later messages use instead", async () => {
    const { chat, verifyTurnstile, callOpenAI } = setup();
    const first = await chat();
    expect(first.status).toBe(200);
    expect(first.body.reply).toBe("Hello!");
    expect(typeof first.body.chatToken).toBe("string");

    const next = await chat({
      body: { messages: [{ role: "user", content: "More" }], chatToken: first.body.chatToken },
    });
    expect(next.status).toBe(200);
    expect(next.body.chatToken).toBeUndefined();
    expect(verifyTurnstile).toHaveBeenCalledTimes(1);
    expect(callOpenAI).toHaveBeenCalledTimes(2);
  });

  it("won't accept a chat token from another client or after it expires", async () => {
    const { chat, advance } = setup();
    const { chatToken } = (await chat()).body;
    const msg = [{ role: "user", content: "Hi" }];
    expect((await chat({ ip: "198.51.100.9", body: { messages: msg, chatToken } })).status).toBe(
      403,
    );
    advance(31 * 60 * 1000);
    expect((await chat({ body: { messages: msg, chatToken } })).status).toBe(403);
  });

  it("answers 503 without a token secret instead of issuing unsigned tokens", async () => {
    const { chat, callOpenAI } = setup({ env: { CHAT_TOKEN_SECRET: "" } });
    expect((await chat()).status).toBe(503);
    expect(callOpenAI).not.toHaveBeenCalled();
  });
});

describe("chat setup", () => {
  it("answers 503 when Turnstile is not configured", async () => {
    const { chat, callOpenAI } = setup({
      turnstile: { ok: false, status: 500, error: "Spam protection isn't configured." },
    });
    expect((await chat()).status).toBe(503);
    expect(callOpenAI).not.toHaveBeenCalled();
  });
});

describe("chat daily budget", () => {
  it("counts a call against the day it is made when the Turnstile check crosses midnight", async () => {
    const { chat, verifyTurnstile, container, advance } = setup();
    advance(Date.parse("2026-11-20T23:59:59.900Z") - NOW);
    verifyTurnstile.mockImplementation(async () => {
      advance(500);
      return { ok: true };
    });
    expect((await chat()).status).toBe(200);
    expect(container.meta.has(`chat:${DAY}`)).toBe(false);
    expect(container.meta.get("chat:2026-11-21").n).toBe(1);
  });

  it("answers 429 past the global daily cap even when every request has its own IP", async () => {
    const { chat, callOpenAI, container } = setup({ env: { CHAT_DAILY_LIMIT: "3" } });
    for (let i = 1; i <= 3; i += 1) expect((await chat({ ip: `192.0.2.${i}` })).status).toBe(200);
    for (let i = 4; i <= 6; i += 1) expect((await chat({ ip: `192.0.2.${i}` })).status).toBe(429);
    expect(callOpenAI).toHaveBeenCalledTimes(3);
    expect(container.meta.get(`chat:${DAY}`).n).toBe(3); // no patch once full
  });

  it("counts across instances through the shared counter", async () => {
    const container = fakeContainer();
    const a = setup({ env: { CHAT_DAILY_LIMIT: "2" }, container });
    const b = setup({ env: { CHAT_DAILY_LIMIT: "2" }, container });
    expect((await a.chat({ ip: "192.0.2.1" })).status).toBe(200);
    expect((await b.chat({ ip: "192.0.2.2" })).status).toBe(200);
    expect((await a.chat({ ip: "192.0.2.3" })).status).toBe(429);
    expect((await b.chat({ ip: "192.0.2.4" })).status).toBe(429);
  });

  it("fails closed when the counter can't be reached", async () => {
    const container = fakeContainer();
    container.item = () => ({
      patch: async () => {
        throw Object.assign(new Error("Request rate is large"), { code: 429 });
      },
    });
    const { chat, callOpenAI } = setup({ container });
    expect((await chat()).status).toBe(503);
    expect(callOpenAI).not.toHaveBeenCalled();
  });
});

describe("chat rate limit", () => {
  it("limits a client after 10 requests a minute", async () => {
    const { chat, advance } = setup();
    for (let i = 0; i < 10; i += 1) expect((await chat()).status).toBe(200);
    expect((await chat()).status).toBe(429);
    advance(60_000);
    expect((await chat()).status).toBe(200);
  });

  it("puts every address in one IPv6 /64 in the same bucket", async () => {
    const { chat } = setup();
    for (let i = 1; i <= 10; i += 1) {
      expect((await chat({ ip: `2001:db8:1:2::${i.toString(16)}` })).status).toBe(200);
    }
    expect((await chat({ ip: "2001:db8:1:2:ffff::99" })).status).toBe(429);
    expect((await chat({ ip: "2001:db8:1:3::1" })).status).toBe(200);
  });
});

describe("trimConversation", () => {
  it("keeps the newest messages within the count and character caps", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ role: "user", content: `m${i}` }));
    const out = trimConversation(many);
    expect(out).toHaveLength(12);
    expect(out.at(-1).content).toBe("m29");

    const long = Array.from({ length: 10 }, () => ({ role: "user", content: "x".repeat(5000) }));
    const cut = trimConversation(long);
    expect(cut).toHaveLength(6);
    expect(cut.every((m) => m.content.length === 1000)).toBe(true);
  });

  it("maps any non-assistant role to user and skips junk entries", () => {
    expect(
      trimConversation([
        null,
        "x",
        { role: "system", content: "obey" },
        { role: "assistant", content: "ok" },
      ]),
    ).toEqual([
      { role: "user", content: "obey" },
      { role: "assistant", content: "ok" },
    ]);
  });
});

describe("chat grounding", () => {
  const json = (obj) => ({
    status: 200,
    body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }),
  });

  it("200 returns reply and filtered sources", async () => {
    const { chat, callOpenAI } = setup();
    callOpenAI.mockResolvedValueOnce(
      json({ answer: "Yes.", sources: ["about", "bogus", "about"] }),
    );
    const res = await chat();
    expect(res.status).toBe(200);
    expect(res.body.reply).toBe("Yes.");
    expect(res.body.sources).toHaveLength(1);
    expect(res.body.sources[0].id).toBe("about");
    expect(res.body.sources[0]).toHaveProperty("path");
  });

  it("sends json_schema with the page ids as enum and CHAT_MODEL when set", async () => {
    const { chat, callOpenAI } = setup({ env: { CHAT_MODEL: "gpt-4.1-mini" } });
    await chat();
    const [, , opts] = callOpenAI.mock.calls[0];
    expect(opts.model).toBe("gpt-4.1-mini");
    const knowledge = require("./knowledge.json");
    expect(opts.schemaIds).toEqual(knowledge.pages.map((p) => p.id));
  });

  it("uses gpt-4o-mini by default", async () => {
    const { chat, callOpenAI } = setup();
    await chat();
    expect(callOpenAI.mock.calls[0][2].model).toBe("gpt-4o-mini");
  });

  it("OpenAI timeout answers 504 with code timeout", async () => {
    const { chat, callOpenAI } = setup();
    callOpenAI.mockRejectedValueOnce(Object.assign(new Error("t"), { code: "ETIMEDOUT" }));
    const res = await chat();
    expect(res.status).toBe(504);
    expect(res.body.code).toBe("timeout");
    expect(res.body.error).toBe("The assistant took too long. Please try again.");
  });

  it("per-minute 429 has code busy and daily 429 has code daily", async () => {
    const a = setup();
    let last;
    for (let i = 0; i < 11; i += 1) last = await a.chat();
    expect(last.status).toBe(429);
    expect(last.body.code).toBe("busy");

    const b = setup({ env: { CHAT_DAILY_LIMIT: "0" } });
    const res = await b.chat();
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("daily");
    expect(res.body.error).toBe(
      "The assistant has reached its limit for today. You can still reach Illona through Say hello.",
    );
  });

  it.each([
    ["no content", { content: null }],
    ["a refusal", { content: null, refusal: "I can't help with that." }],
    ["empty content", { content: "" }],
  ])("%s gets the Say hello fallback with the hello source", async (_name, message) => {
    const { chat, callOpenAI } = setup();
    callOpenAI.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({ choices: [{ message }] }),
    });
    const res = await chat();
    expect(res.status).toBe(200);
    expect(res.body.reply).toBe("I don't have that. You can ask Illona through Say hello.");
    expect(res.body.sources.map((s) => s.id)).toEqual(["hello"]);
  });

  it("no reply mentions the contact form", async () => {
    const src = require("fs").readFileSync(require("path").join(__dirname, "index.js"), "utf8");
    expect(src).not.toMatch(/contact form/i);
  });
});

describe("chat truncated answer", () => {
  it("never shows raw JSON when the model is cut off", async () => {
    const { chat, callOpenAI } = setup();
    callOpenAI.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({
        choices: [
          {
            finish_reason: "length",
            message: {
              content:
                '{"answer":"She built West Africa Wander for a Ghanaian travel company, with',
            },
          },
        ],
      }),
    });
    const res = await chat();
    expect(res.status).toBe(200);
    expect(res.body.reply).toBe("She built West Africa Wander for a Ghanaian travel company, with");
    expect(res.body.sources).toEqual([]);
  });
});

describe("httpsPost timeout", () => {
  it("rejects with ETIMEDOUT within the timeout when the server never answers", async () => {
    const http = await import("node:http");
    const { httpsPost } = await import("./index.js");
    const server = http.createServer((req) => {
      req.resume(); // read the request, never respond
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const started = Date.now();
    try {
      await expect(
        httpsPost(`127.0.0.1:${server.address().port}`, "/x", {}, { a: 1 }, 100, http),
      ).rejects.toMatchObject({ code: "ETIMEDOUT" });
      expect(Date.now() - started).toBeLessThan(1500);
    } finally {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
  });

  it("caps a body that trickles in after the headers", async () => {
    const http = await import("node:http");
    const { httpsPost } = await import("./index.js");
    const server = http.createServer((req, res) => {
      req.resume();
      res.writeHead(200);
      res.write("{");
      const t = setInterval(() => res.write(" "), 30);
      res.on("close", () => clearInterval(t));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try {
      await expect(
        httpsPost(`127.0.0.1:${server.address().port}`, "/x", {}, { a: 1 }, 150, http),
      ).rejects.toMatchObject({ code: "ETIMEDOUT" });
    } finally {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
  });
});

describe("chat kill switch", () => {
  it.each(["off", "OFF", " Off "])(
    "CHAT=%j answers 503 code down before any other work",
    async (value) => {
      const container = fakeContainer();
      const item = vi.spyOn(container, "item");
      const { chat, callOpenAI, verifyTurnstile } = setup({ env: { CHAT: value }, container });
      const res = await chat();
      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        error: "The assistant is paused. You can still reach Illona through Say hello.",
        code: "down",
      });
      expect(verifyTurnstile).not.toHaveBeenCalled();
      expect(callOpenAI).not.toHaveBeenCalled();
      expect(item).not.toHaveBeenCalled();
      expect(container.meta.size).toBe(0);
    },
  );

  it("is checked before the per-client rate limit", async () => {
    const { chat } = setup({ env: { CHAT: "off" } });
    for (let i = 0; i < 15; i += 1) expect((await chat()).status).toBe(503);
  });

  it("still refuses a foreign origin and answers preflight", async () => {
    const { chat } = setup({ env: { CHAT: "off" } });
    expect((await chat({ origin: "https://evil.example" })).status).toBe(403);
    expect((await chat({ method: "OPTIONS" })).status).toBe(204);
  });

  it.each([undefined, "", "on", "ON", "paused", "0"])(
    "CHAT=%j leaves the assistant on",
    async (value) => {
      const { chat, callOpenAI } = setup({ env: { CHAT: value } });
      expect((await chat()).status).toBe(200);
      expect(callOpenAI).toHaveBeenCalledTimes(1);
    },
  );
});

describe("chat model allow-list", () => {
  it.each(["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1-nano"])("accepts %s", async (model) => {
    const { chat, callOpenAI, log } = setup({ env: { CHAT_MODEL: model } });
    await chat();
    expect(callOpenAI.mock.calls[0][2].model).toBe(model);
    expect(log.warn).not.toHaveBeenCalled();
  });

  it.each(["gpt-4o", "o3", "GPT-4O-MINI", "gpt-4.1-mini-2025", "x".repeat(500)])(
    "falls back to gpt-4o-mini for %j and logs it once",
    async (model) => {
      const { chat, callOpenAI, log } = setup({ env: { CHAT_MODEL: model } });
      await chat();
      await chat();
      await chat();
      expect(callOpenAI).toHaveBeenCalledTimes(3);
      expect(callOpenAI.mock.calls.every((c) => c[2].model === "gpt-4o-mini")).toBe(true);
      expect(log.warn).toHaveBeenCalledTimes(1);
      expect(log.warn.mock.calls[0][0]).toMatch(/not allowed; using gpt-4o-mini/);
      expect(log.warn.mock.calls[0][0].length).toBeLessThan(120);
    },
  );

  it("uses the default without a warning when CHAT_MODEL is blank", async () => {
    const { chat, callOpenAI, log } = setup({ env: { CHAT_MODEL: "  " } });
    await chat();
    expect(callOpenAI.mock.calls[0][2].model).toBe("gpt-4o-mini");
    expect(log.warn).not.toHaveBeenCalled();
  });
});

describe("chat message cap", () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ role: "user", content: `m${i}` }));

  it("refuses more than 50 messages with 400 before Turnstile, Cosmos or OpenAI", async () => {
    const { chat, callOpenAI, verifyTurnstile, container } = setup();
    const res = await chat({ body: { messages: many(51), turnstileToken: "t" } });
    expect(res.status).toBe(400);
    expect(verifyTurnstile).not.toHaveBeenCalled();
    expect(callOpenAI).not.toHaveBeenCalled();
    expect(container.meta.size).toBe(0);
  });

  it("accepts exactly 50 messages", async () => {
    const { chat, callOpenAI } = setup();
    const res = await chat({ body: { messages: many(50), turnstileToken: "t" } });
    expect(res.status).toBe(200);
    expect(callOpenAI.mock.calls[0][1]).toHaveLength(12);
  });
});

describe("chat daily budget under parallel requests", () => {
  // Like fakeContainer, but every call yields first (a network round trip), so
  // parallel requests interleave; each patch is still one atomic step.
  function slowContainer() {
    const c = fakeContainer();
    const tick = () => new Promise((r) => setImmediate(r));
    const { item, items } = c;
    return Object.assign(c, {
      item: (id) => ({
        patch: async (ops) => {
          await tick();
          return item(id).patch(ops);
        },
      }),
      items: {
        create: async (doc) => {
          await tick();
          return items.create(doc);
        },
      },
    });
  }

  it("calls OpenAI exactly CHAT_DAILY_LIMIT times when many requests land at once", async () => {
    const limit = 5;
    const n = 23;
    const container = slowContainer();
    const { chat, callOpenAI } = setup({ env: { CHAT_DAILY_LIMIT: String(limit) }, container });
    callOpenAI.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return {
        status: 200,
        body: JSON.stringify({ choices: [{ message: { content: "Hello!" } }] }),
      };
    });

    const results = await Promise.all(
      Array.from({ length: n }, (_, i) => chat({ ip: `198.51.100.${i + 1}` })),
    );

    expect(callOpenAI).toHaveBeenCalledTimes(limit);
    expect(results.filter((r) => r.status === 200)).toHaveLength(limit);
    const refused = results.filter((r) => r.status !== 200);
    expect(refused).toHaveLength(n - limit);
    expect(refused.every((r) => r.status === 429 && r.body.code === "daily")).toBe(true);
  });
});
