// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";

// vi.mock does not reach CommonJS require, so the handler takes its
// dependencies as arguments.
const require = createRequire(import.meta.url);
// index.js loads ../shared/media at start, which needs sharp, an api-only
// package the root install doesn't have. Tests pass storeVisitorImage in, so
// the real module is never used.
const mediaPath = require.resolve("../shared/media.js");
require.cache[mediaPath] = {
  id: mediaPath,
  filename: mediaPath,
  loaded: true,
  exports: { storeVisitorImage: () => {} },
};
const { createHandler } = require("./index.js");
const { messageAlertEmail } = require("./messageAlert.js");
const { SMS_FIELD_MAX } = require("./inquiryAlert.js");
const { createFakeCosmos } = require("../shared/fakeCosmos.js");

const MESSAGE = {
  name: "Ama Owusu",
  email: "ama@example.com",
  subject: "A new website",
  message: "Hello,\nI need a site for my bakery.",
};

// One fake container per collection. `query` answers the conflict checks.
function fakeDatabase({ create, existing = [] } = {}) {
  const created = [];
  const container = {
    items: {
      create: vi.fn(
        create ||
          (async (doc) => {
            created.push(doc);
            return { resource: doc };
          }),
      ),
      query: () => ({ fetchAll: async () => ({ resources: existing }) }),
    },
  };
  return { created, container, db: { container: () => container } };
}

function setup({
  turnstile = { ok: true },
  database = fakeDatabase(),
  sendEmail = vi.fn(async () => ({ ok: true, id: "e1" })),
  clock = { ms: Date.parse("2026-10-20T09:00:00Z") },
  storeVisitorImage = vi.fn(),
  sendSms = vi.fn(async () => ({ ok: true })),
} = {}) {
  const verifyTurnstile = vi.fn(async () => turnstile);
  const run = createHandler({
    getDatabase: () => database.db,
    verifyTurnstile,
    storeVisitorImage,
    sendEmail,
    sendSms,
    now: () => clock.ms,
  });
  const call = async (collection, body, headers = {}) => {
    const context = {
      bindingData: { collection },
      res: null,
      log: Object.assign(vi.fn(), { error: vi.fn(), warn: vi.fn() }),
    };
    await run(context, { headers, body });
    return { status: context.res.status, body: JSON.parse(context.res.body), context };
  };
  return { call, verifyTurnstile, database, sendEmail, sendSms };
}

describe("POST /api/submit/{collection}", () => {
  it("saves a valid message and answers 201 with the row", async () => {
    const { call, database } = setup();

    const { status, body } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(201);
    expect(database.created).toHaveLength(1);
    expect(body).toMatchObject({ ...MESSAGE, status: "new" });
    expect(body.$id).toBeTruthy();
  });

  it("rejects invalid fields before spending the Turnstile token", async () => {
    const { call, verifyTurnstile, database } = setup();

    const { status } = await call("messages", { ...MESSAGE, email: "nope", turnstileToken: "t" });

    expect(status).toBe(400);
    expect(verifyTurnstile).not.toHaveBeenCalled();
    expect(database.created).toHaveLength(0);
  });

  it("refuses the submission when Turnstile fails", async () => {
    const { call, database } = setup({
      turnstile: { ok: false, status: 403, error: "The spam check failed. Please try again." },
    });

    const { status, body } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(403);
    expect(body.error).toMatch(/spam check/);
    expect(database.created).toHaveLength(0);
  });

  it("answers 500 and logs when the save fails", async () => {
    const database = fakeDatabase({
      create: () => Promise.reject(new Error("Cosmos unavailable")),
    });
    const { call } = setup({ database });

    const { status, context } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(500);
    expect(context.log.error).toHaveBeenCalledWith("submit/messages failed:", "Cosmos unavailable");
  });

  it("never shows the visitor the database's own error text", async () => {
    // Cosmos SDK errors carry the HTTP status in `code`.
    const cosmosError = Object.assign(new Error('Message: {"Errors":["partition key mismatch"]}'), {
      code: 400,
    });
    const database = fakeDatabase({ create: () => Promise.reject(cosmosError) });
    const { call } = setup({ database });

    const { status, body, context } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(500);
    expect(body.error).toBe("Couldn't save that. Please try again.");
    expect(context.log.error).toHaveBeenCalledWith("submit/messages failed:", cosmosError.message);
  });

  it("never shows the visitor other server errors marked 400", async () => {
    const internal = Object.assign(new Error("Invalid blob name"), { status: 400 });
    const database = fakeDatabase({ create: () => Promise.reject(internal) });
    const { call } = setup({ database });

    const { status, body } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(500);
    expect(body.error).toBe("Couldn't save that. Please try again.");
  });

  it("still shows the visitor why their photo was refused", async () => {
    const storeVisitorImage = vi
      .fn()
      .mockImplementation(() =>
        Promise.reject(
          Object.assign(new Error("The photo is too large (max 5 MB)."), { status: 400 }),
        ),
      );
    const { call, database } = setup({ storeVisitorImage });

    const { status, body } = await call("testimonials", {
      name: "Ama",
      role: "Founder",
      content: "Great work.",
      imageData: "data:image/png;base64,AAAA",
      turnstileToken: "t",
    });

    expect(status).toBe(400);
    expect(body.error).toBe("The photo is too large (max 5 MB).");
    expect(database.created).toHaveLength(0);
  });

  it("answers 409 when the booking slot is already taken", async () => {
    const { call, database } = setup({ database: fakeDatabase({ existing: [{ id: "b1" }] }) });

    const { status } = await call("bookings", {
      name: "Ama",
      email: "ama@example.com",
      meetingType: "Discovery call",
      preferredDate: "2026-10-22",
      preferredTime: "10:00",
      timezone: "Africa/Accra",
      turnstileToken: "t",
    });

    expect(status).toBe(409);
    expect(database.created).toHaveLength(0);
  });
});

describe("booking slots", () => {
  const BOOKING = {
    name: "Ama",
    email: "ama@example.com",
    meetingType: "Discovery call",
    preferredDate: "2026-10-22",
    preferredTime: "10:00 AM",
    timezone: "Africa/Accra",
    turnstileToken: "t",
  };
  const withCosmos = () => {
    const db = createFakeCosmos();
    return { db, ...setup({ database: { db } }) };
  };

  it("lets exactly one of two concurrent bookings for a slot through", async () => {
    const { db, call } = withCosmos();

    const results = await Promise.all([call("bookings", BOOKING), call("bookings", BOOKING)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error).toBe(
      "That time was just booked. Please choose a different time.",
    );
    const { resources } = await db
      .container("bookings")
      .items.query({ query: "SELECT * FROM c" })
      .fetchAll();
    expect(resources).toHaveLength(1);
  });

  it("treats 10:00 am and 10:00 AM as the same slot and stores the offered label", async () => {
    const { call } = withCosmos();

    const first = await call("bookings", { ...BOOKING, preferredTime: "10:00 am" });
    const second = await call("bookings", BOOKING);

    expect(first.status).toBe(201);
    expect(first.body.preferredTime).toBe("10:00 AM");
    expect(second.status).toBe(409);
  });

  it("refuses a slot held by an older row with a random id", async () => {
    const { db, call } = withCosmos();
    db.container("bookings").seed({
      id: "legacy1",
      preferredDate: "2026-10-22",
      preferredTime: "10:00 AM",
    });

    const { status } = await call("bookings", { ...BOOKING, preferredTime: "10:00am" });

    expect(status).toBe(409);
  });

  it("allows another time on the same day", async () => {
    const { call } = withCosmos();

    await call("bookings", BOOKING);
    const { status } = await call("bookings", { ...BOOKING, preferredTime: "11:00 AM" });

    expect(status).toBe(201);
  });

  it.each([
    ["a time the form doesn't offer", { preferredTime: "10:30 AM" }, "preferredTime"],
    ["a past date", { preferredDate: "2026-10-19" }, "preferredDate"],
    ["a date past the booking window", { preferredDate: "2027-06-01" }, "preferredDate"],
  ])("answers 400 for %s without spending the Turnstile token", async (_, change, field) => {
    const { call, verifyTurnstile, database } = setup();

    const { status, body } = await call("bookings", { ...BOOKING, ...change });

    expect(status).toBe(400);
    expect(body.error).toContain(field);
    expect(verifyTurnstile).not.toHaveBeenCalled();
    expect(database.created).toHaveLength(0);
  });
});

describe("admin alert for a new contact message", () => {
  beforeEach(() => {
    process.env.RESEND_TO_EMAIL = "admin@example.com";
  });
  afterEach(() => {
    delete process.env.RESEND_TO_EMAIL;
  });

  it("emails the admin once, after the row is saved, with the visitor's text escaped", async () => {
    const { call, database, sendEmail } = setup();

    const { status, body } = await call("messages", {
      name: "<b>Ama</b> & Co",
      email: "ama@example.com",
      subject: "<img src=x onerror=alert(1)>",
      message: "<script>alert(1)</script>\nSecond line",
      turnstileToken: "t",
    });

    expect(status).toBe(201);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(database.container.items.create.mock.invocationCallOrder[0]).toBeLessThan(
      sendEmail.mock.invocationCallOrder[0],
    );
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe("admin@example.com");
    expect(mail.replyTo).toBe("ama@example.com");
    expect(mail.subject).toBe("New message: <img src=x onerror=alert(1)>");
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<img src=x");
    expect(mail.html).not.toContain("<b>Ama</b>");
    expect(mail.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;<br>Second line");
    expect(mail.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(mail.html).toContain("&lt;b&gt;Ama&lt;/b&gt; &amp; Co");
    expect(mail.html).toContain("ama@example.com");
    expect(mail.text).toContain("<script>alert(1)</script>\nSecond line");
    expect(body.$id).toBeTruthy();
  });

  it("puts the subject on one line", async () => {
    const { call, sendEmail } = setup();

    await call("messages", { ...MESSAGE, subject: "Two\r\nlines", turnstileToken: "t" });

    expect(sendEmail.mock.calls[0][0].subject).toBe("New message: Two lines");
  });

  it.each(["ama,boss@example.com", "ama;x@example.com", "<ama>@example.com", 'a"b@example.com'])(
    "leaves out reply-to and says so when the address is %s",
    async (email) => {
      const { call, sendEmail } = setup();

      const { status } = await call("messages", { ...MESSAGE, email, turnstileToken: "t" });

      expect(status).toBe(201);
      const mail = sendEmail.mock.calls[0][0];
      expect(mail).not.toHaveProperty("replyTo");
      expect(mail.html).toContain("looked malformed");
      expect(mail.html).not.toContain("Reply to this email");
      expect(mail.text).toContain("looked malformed");
    },
  );

  it("does not mention a malformed address when it is fine", async () => {
    const { call, sendEmail } = setup();

    await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(sendEmail.mock.calls[0][0].html).not.toContain("malformed");
  });

  it("says (no subject) when the subject is only whitespace", () => {
    // The form check rejects a blank subject, so this is the template's own fallback.
    const mail = messageAlertEmail({ ...MESSAGE, subject: " \r\n " });

    expect(mail.subject).toBe("New message: (no subject)");
    expect(mail.text).toContain("Subject: (no subject)");
    expect(mail.html).toContain("(no subject)");
  });

  it("links to the admin dashboard", async () => {
    const { call, sendEmail } = setup();

    await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(sendEmail.mock.calls[0][0].html).toContain(
      'href="https://oceaniccoder.dev/admin/dashboard"',
    );
  });

  it("sends nothing when validation fails", async () => {
    const { call, sendEmail } = setup();

    await call("messages", { ...MESSAGE, message: "", turnstileToken: "t" });

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing when Turnstile fails", async () => {
    const { call, sendEmail } = setup({
      turnstile: { ok: false, status: 403, error: "The spam check failed. Please try again." },
    });

    await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing when the save fails", async () => {
    const { call, sendEmail } = setup({
      database: fakeDatabase({ create: () => Promise.reject(new Error("Cosmos unavailable")) }),
    });

    await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends nothing for other forms", async () => {
    const { call, sendEmail } = setup();

    const { status } = await call("testimonials", {
      name: "Ama",
      role: "Founder",
      content: "Great work.",
      turnstileToken: "t",
    });

    expect(status).toBe(201);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("still answers 201 and logs an error when the send throws", async () => {
    const sendEmail = vi.fn().mockImplementation(() => Promise.reject(new Error("socket hang up")));
    const { call } = setup({ sendEmail });

    const { status, body, context } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(201);
    expect(context.log.error).toHaveBeenCalledWith(
      `submit/messages: alert email for ${body.$id} failed:`,
      "socket hang up",
    );
  });

  it("still answers 201 and logs an error when Resend refuses the email", async () => {
    const sendEmail = vi.fn(async () => ({ ok: false, error: "no recipient" }));
    const { call } = setup({ sendEmail });

    const { status, body, context } = await call("messages", { ...MESSAGE, turnstileToken: "t" });

    expect(status).toBe(201);
    expect(context.log.error).toHaveBeenCalledWith(
      `submit/messages: alert email for ${body.$id} failed:`,
      "no recipient",
    );
  });
});

describe("admin alert caps", () => {
  const from = (ip) => ({ "x-forwarded-for": ip });
  const HOUR_MS = 60 * 60 * 1000;

  beforeEach(() => {
    process.env.RESEND_TO_EMAIL = "admin@example.com";
  });
  afterEach(() => {
    delete process.env.RESEND_TO_EMAIL;
  });

  it("stops emailing after 3 messages an hour from one IP but still saves them", async () => {
    const clock = { ms: Date.parse("2026-10-20T09:00:00Z") };
    const { call, sendEmail, database } = setup({ clock });
    const send = () => call("messages", { ...MESSAGE, turnstileToken: "t" }, from("203.0.113.7"));

    for (let i = 0; i < 3; i += 1) await send();
    const fourth = await send();
    const fifth = await send();

    expect(fourth.status).toBe(201);
    expect(fifth.status).toBe(201);
    expect(database.created).toHaveLength(5);
    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect(fourth.context.log.warn).toHaveBeenCalledWith(
      "submit/messages: alert cap of 3 an hour from one IP reached; saving without alerting",
    );
    expect(fifth.context.log.warn).not.toHaveBeenCalled();

    // Another IP still gets through, and the first one does again an hour later.
    await call("messages", { ...MESSAGE, turnstileToken: "t" }, from("198.51.100.4"));
    expect(sendEmail).toHaveBeenCalledTimes(4);
    clock.ms += HOUR_MS;
    await send();
    expect(sendEmail).toHaveBeenCalledTimes(5);
  });

  it("stops emailing after 50 messages a day in total", async () => {
    const { call, sendEmail, database } = setup();
    const sendFrom = (i) =>
      call("messages", { ...MESSAGE, turnstileToken: "t" }, from(`203.0.113.${i}`));

    for (let i = 1; i <= 50; i += 1) await sendFrom(i);
    const over = await sendFrom(51);

    expect(over.status).toBe(201);
    expect(database.created).toHaveLength(51);
    expect(sendEmail).toHaveBeenCalledTimes(50);
    expect(over.context.log.warn).toHaveBeenCalledWith(
      "submit/messages: alert cap of 50 a day reached; saving without alerting",
    );
  });
});

describe("admin alerts for a new project inquiry", () => {
  const INQUIRY = {
    name: "Ama Owusu",
    email: "ama@example.com",
    projectType: "Website",
    description: "A site for my bakery.",
  };
  const from = (ip) => ({ "x-forwarded-for": ip });

  beforeEach(() => {
    process.env.RESEND_TO_EMAIL = "admin@example.com";
    process.env.ADMIN_PHONE = "+233200000000";
  });
  afterEach(() => {
    delete process.env.RESEND_TO_EMAIL;
    delete process.env.ADMIN_PHONE;
  });

  it("emails and texts the admin once, after the row is saved, from the saved row", async () => {
    const { call, database, sendEmail, sendSms } = setup();

    const { status } = await call("project_inquiries", {
      ...INQUIRY,
      name: "<b>Ama</b>",
      turnstileToken: "t",
    });

    expect(status).toBe(201);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendSms).toHaveBeenCalledTimes(1);
    const saveOrder = database.container.items.create.mock.invocationCallOrder[0];
    expect(saveOrder).toBeLessThan(sendEmail.mock.invocationCallOrder[0]);
    expect(saveOrder).toBeLessThan(sendSms.mock.invocationCallOrder[0]);
    const mail = sendEmail.mock.calls[0][0];
    expect(mail.to).toBe("admin@example.com");
    expect(mail.replyTo).toBe("ama@example.com");
    expect(mail.subject).toBe("New project inquiry from <b>Ama</b>");
    expect(mail.html).not.toContain("<b>Ama</b>");
    expect(mail.html).toContain("&lt;b&gt;Ama&lt;/b&gt;");
    expect(mail.html).toContain('href="https://oceaniccoder.dev/admin/dashboard"');
    expect(sendSms).toHaveBeenCalledWith(
      "+233200000000",
      "New inquiry from <b>Ama</b> (Website). View: oceaniccoder.dev/admin/dashboard",
    );
  });

  it("cuts long names and project types short in the SMS and subject", async () => {
    const { call, sendEmail, sendSms } = setup();

    await call("project_inquiries", {
      ...INQUIRY,
      name: "N".repeat(100),
      projectType: "P".repeat(100),
      turnstileToken: "t",
    });

    const sms = sendSms.mock.calls[0][1];
    expect(sms).toContain(`${"N".repeat(SMS_FIELD_MAX - 3)}...`);
    expect(sms).toMatch(/^[\x20-\x7e]*$/);
    expect(sms).not.toContain("N".repeat(SMS_FIELD_MAX));
    expect(sms).not.toContain("P".repeat(SMS_FIELD_MAX));
    expect(sms.length).toBeLessThanOrEqual(160);
    expect(sendEmail.mock.calls[0][0].subject.length).toBeLessThanOrEqual(90);
  });

  it("sends nothing without a valid Turnstile token", async () => {
    const { call, sendEmail, sendSms, database } = setup({
      turnstile: { ok: false, status: 403, error: "The spam check failed. Please try again." },
    });

    const { status } = await call("project_inquiries", INQUIRY);

    expect(status).toBe(403);
    expect(database.created).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendSms).not.toHaveBeenCalled();
  });

  it("sends nothing when the save fails", async () => {
    const { call, sendEmail, sendSms } = setup({
      database: fakeDatabase({ create: () => Promise.reject(new Error("Cosmos unavailable")) }),
    });

    await call("project_inquiries", { ...INQUIRY, turnstileToken: "t" });

    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendSms).not.toHaveBeenCalled();
  });

  it("skips the SMS when ADMIN_PHONE is not set", async () => {
    delete process.env.ADMIN_PHONE;
    const { call, sendEmail, sendSms } = setup();

    await call("project_inquiries", { ...INQUIRY, turnstileToken: "t" });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it("still answers 201 and logs when the SMS fails", async () => {
    const sendSms = vi.fn(async () => ({ ok: false, error: "Africa's Talking 500" }));
    const { call } = setup({ sendSms });

    const { status, body, context } = await call("project_inquiries", {
      ...INQUIRY,
      turnstileToken: "t",
    });

    expect(status).toBe(201);
    expect(context.log.warn).toHaveBeenCalledWith(
      `submit/project_inquiries: alert SMS for ${body.$id} failed:`,
      "Africa's Talking 500",
    );
  });

  it("sends nothing on the 4th inquiry from one IP in an hour but still saves it", async () => {
    const { call, sendEmail, sendSms, database } = setup();
    const send = () =>
      call("project_inquiries", { ...INQUIRY, turnstileToken: "t" }, from("203.0.113.7"));

    for (let i = 0; i < 3; i += 1) await send();
    const fourth = await send();

    expect(fourth.status).toBe(201);
    expect(database.created).toHaveLength(4);
    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect(sendSms).toHaveBeenCalledTimes(3);
    expect(fourth.context.log.warn).toHaveBeenCalledWith(
      "submit/project_inquiries: alert cap of 3 an hour from one IP reached; saving without alerting",
    );
  });

  it("shares the per-IP cap with contact messages", async () => {
    const { call, sendEmail, sendSms } = setup();
    const ip = from("203.0.113.9");

    for (let i = 0; i < 3; i += 1) await call("messages", { ...MESSAGE, turnstileToken: "t" }, ip);
    await call("project_inquiries", { ...INQUIRY, turnstileToken: "t" }, ip);

    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect(sendSms).not.toHaveBeenCalled();
  });
});
