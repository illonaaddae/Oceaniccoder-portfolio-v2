// @vitest-environment node
import { describe, it, expect } from "vitest";

const ui = await import("./ui.js");

describe("escaping", () => {
  it("escapes HTML special characters", () => {
    expect(ui.esc(`<b a="1">&'</b>`)).toBe("&lt;b a=&quot;1&quot;&gt;&amp;&#39;&lt;/b&gt;");
    expect(ui.esc(null)).toBe("");
  });
  it("only allows https links (and localhost for development)", () => {
    expect(ui.safeUrl("https://oceaniccoder.dev/q/abc")).toBe("https://oceaniccoder.dev/q/abc");
    expect(ui.safeUrl("http://localhost:5173/q/abc")).toBe("http://localhost:5173/q/abc");
    expect(ui.safeUrl("javascript:alert(1)")).toBe("#");
    expect(ui.safeUrl("http://evil.example")).toBe("#");
  });
  it("keeps line breaks", () => expect(ui.multiline("a\n<b>")).toBe("a<br>&lt;b&gt;"));
});

describe("blocks", () => {
  it("renders a code as one selectable, unspaced run of digits", () => {
    const html = ui.codeBlock({ label: "Your code", code: "004217" });
    expect(html).toContain(">004217</div>");
    expect(html).toContain("-webkit-user-select:all;user-select:all");
    expect(html).toContain("monospace");
    expect(ui.codeBlock({ code: "<x>" })).not.toContain("<x>");
  });
  it("escapes every value it is given", () => {
    const html = ui.card({ title: "<t>", highlight: "<h>", rows: [["<l>", "<v>"]] });
    expect(html).not.toMatch(/<t>|<h>|<l>|<v>/);
  });
  it("renders a button with a safe href", () => {
    expect(ui.button({ href: "javascript:x", label: "Go" })).toContain('href="#"');
  });
  it("wraps content in the branded shell with the preview text and reason", () => {
    const html = ui.shell({ preview: "Hi <there>", body: "<p>x</p>", reason: "Because" });
    expect(html).toContain("OceanicCoder");
    expect(html).toContain("Hi &lt;there&gt;");
    expect(html).toContain("Because");
    expect(html).toContain("<p>x</p>");
  });
  it("joins plain-text lines and drops empty parts", () => {
    expect(ui.lines("a", "", null, "b")).toBe("a\nb");
  });
});

describe("card", () => {
  it("puts the title, figure and stamp on the brand head, rows on white below", () => {
    const html = ui.card({
      title: "Receipt",
      status: { label: "Paid", tone: "ok" },
      highlight: "GHS 5,100.00",
      rows: [["Invoice", "INV-1"]],
    });
    expect(html).toContain('bgcolor="#04333b"');
    expect(html).toContain('stamp-paid-dark@3x.png" width="61" height="34" alt="Paid"');
    expect(html).toContain("font-size:32px");
    expect(html).toContain("border-top:0;border-radius:0 0 14px 14px");
  });

  it("drops long figures such as dates to a smaller size", () => {
    const html = ui.card({ title: "Booking", highlight: "Thursday, 15 October 2026 at 10:00 AM" });
    expect(html).toContain("font-size:24px");
  });

  it("gives every titled card the same brand head, so boxes match", () => {
    const html = ui.card({ title: "Notes", body: "<p>x</p>" });
    expect(html).toContain('bgcolor="#04333b"');
    expect(html).toContain("padding:14px 24px");
    expect(html).toContain("border-top:0;border-radius:0 0 14px 14px");
  });

  it("is a plain bordered box when there is no title, figure or status", () => {
    const html = ui.card({ rows: [["Paid so far", "GHS 6,000.00"]] });
    expect(html).not.toContain("bgcolor");
    expect(html).toContain("border-radius:14px;background:#ffffff");
    expect(html).toContain("Paid so far");
  });

  it("sets references in mono", () => {
    const html = ui.card({ rows: [["Reference", "Q-2026-0007-1-K7Q2X9PL"]] });
    expect(html).toMatch(/monospace;font-size:14px;">Q-2026-0007-1-K7Q2X9PL</);
  });
});

describe("money", () => {
  it("groups thousands and names the currency once", () => {
    expect(ui.money(5100, "GHS")).toBe("GHS 5,100.00");
    expect(ui.money("3413.025", "GHS")).toBe("GHS 3,413.03");
    expect(ui.money(12.5)).toBe("12.50");
  });
});

describe("dark mode", () => {
  const html = ui.shell({ preview: "", body: "<p>x</p>", reason: "r" });

  it("opts in to dark mode and ships the dark rules", () => {
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain("@media (prefers-color-scheme:dark)");
  });

  it("keys every dark rule on a value the templates actually write inline", () => {
    const tones = ["ok", "warn", "info", "danger"];
    const sample = [
      html,
      ui.card({ title: "T", highlight: "GHS 1.00", rows: [["a", "b"]] }),
      ui.button({ href: "https://x.dev", label: "Go" }),
      ...tones.map((tone) => ui.heading({ eyebrow: "e", title: "t", tone })),
      ...tones.map((tone) => ui.notice({ tone, text: "n" })),
    ].join("");
    const needles = [...html.matchAll(/\[style\*="([^"]+)"\]/g)].map((m) => m[1]);
    expect(needles.length).toBeGreaterThan(10);
    for (const needle of needles) expect(sample, needle).toContain(needle);
  });
});

describe("frame", () => {
  const IMG = "https://oceaniccoder.dev/images/email/";
  const html = ui.shell({
    preview: "p",
    body: "<p>x</p>",
    reason: "r",
    meta: { label: "Quote", number: "Q-2026-0007" },
  });

  it("runs the brand band edge to edge, with no frame or rounded corners", () => {
    expect(html).toMatch(/<td bgcolor="#04333b" style="background:#04333b;[^"]*;padding:0">/);
    expect(html).not.toContain("border-radius:16px");
    expect(html).toContain("max-width:600px;margin:0 auto");
  });

  it("puts the wave mark and the brand name on the band", () => {
    expect(html).toContain(`src="${IMG}mark@3x.png" width="40" height="40" alt=""`);
    expect(html).toMatch(/class="gmail-screen"[\s\S]*>OceanicCoder</);
    expect(html).not.toContain("header-tech.png");
  });

  it("shows the reference on the right, kept light in Gmail", () => {
    expect(html).toMatch(/<td align="right"[\s\S]*gmail-screen[\s\S]*Quote[\s\S]*Q-2026-0007/);
  });

  it("lets a long reference wrap on a phone instead of overflowing", () => {
    const h = ui.shell({ body: "", meta: { label: "Receipt", number: "Q-2026-0007-1-K7Q2X9PL" } });
    expect(h).toMatch(/overflow-wrap:anywhere">Q-2026-0007-1-K7Q2X9PL</);
  });

  it("escapes the reference", () => {
    const h = ui.shell({ body: "", meta: { label: "<l>", number: "<n>" } });
    expect(h).not.toMatch(/<l>|<n>/);
    expect(h).toContain("&lt;n&gt;");
  });

  it("leaves the reference out without both a label and a number", () => {
    for (const meta of [undefined, { label: "Quote" }, { number: "Q-1" }]) {
      expect(ui.shell({ body: "", meta })).not.toContain('<td align="right"');
    }
  });

  it("ends with the site, the contact address and the reason", () => {
    expect(html).toContain(
      '>oceaniccoder.dev</a> &middot; <a href="mailto:hello@oceaniccoder.dev"',
    );
    expect(html).toMatch(/<br>r<\/td>/);
  });
});

describe("heading", () => {
  it("sits on white with a topic chip, light and dark, beside the eyebrow", () => {
    const html = ui.heading({ eyebrow: "Payment received", title: "Thank you" });
    expect(html).toContain(
      'topic-receipt@3x.png" width="28" height="28" alt="" style="display:block',
    );
    expect(html).toContain(
      'topic-receipt-dark@3x.png" width="28" height="28" alt="" style="display:none',
    );
    expect(html).toContain('<h1 class="oc-h1"');
    expect(html).toMatch(/text-transform:uppercase;color:#0a6e7d">Payment received</);
    expect(html).not.toContain("bgcolor");
  });

  it("uses a named topic, and the warning chip for warnings", () => {
    expect(ui.heading({ title: "t", topic: "bills" })).toContain("topic-bills@3x.png");
    expect(ui.heading({ title: "Paid", tone: "danger" })).toContain("topic-warning@3x.png");
    expect(ui.heading({ title: "Something" })).toContain("topic-alert@3x.png");
  });
});

describe("Gmail dark mode and phone widths", () => {
  it("keeps the brand band and card heads dark and their text white in Gmail", () => {
    const html = ui.card({ title: "Receipt", highlight: "GHS 5,100.00", rows: [["a", "b"]] });
    expect(html).toContain("background-image:linear-gradient(#04333b,#04333b)");
    expect(html).toContain('class="gmail-screen"');
    expect(html).toContain('class="gmail-difference"');
    const shell = ui.shell({ preview: "", body: "", reason: "" });
    expect(shell).toContain('<body class="body"');
    expect(shell).toContain(
      "u + .body .gmail-difference{background:#000;mix-blend-mode:difference}",
    );
  });

  it("keeps an amount on one line", () => {
    const html = ui.card({ title: "T", highlight: "GHS 5,100.00" });
    expect(html).toContain('<span style="white-space:nowrap">GHS 5,100.00</span>');
  });

  it("pins the status stamp to the right of the title", () => {
    const html = ui.card({
      title: "Amount due",
      status: { label: "Due", tone: "warn" },
      highlight: "GHS 1.00",
    });
    expect(html).toMatch(
      /<td align="right" style="vertical-align:top;padding-left:12px;white-space:nowrap;text-align:right"><img src="https:\/\/oceaniccoder\.dev\/images\/email\/stamp-due-dark@3x\.png"/,
    );
  });

  it("tightens the padding on phones", () => {
    const shell = ui.shell({ preview: "", body: "", reason: "" });
    expect(shell).toContain("@media (max-width:480px){.oc-hero{padding:48px 20px!important}");
  });
});

describe("status stamp", () => {
  it("sends Paid and Due as images of the outlined stamp, so Gmail cannot recolour them", () => {
    const paid = ui.card({ title: "Receipt", status: { label: "Paid", tone: "ok" } });
    expect(paid).toContain('src="https://oceaniccoder.dev/images/email/stamp-paid-dark@3x.png"');
    expect(paid).toContain('alt="Paid"');
    const due = ui.card({ title: "Amount due", status: { label: "Due", tone: "warn" } });
    expect(due).toContain('alt="Due"');
  });

  it("draws any other status as an outlined text stamp", () => {
    const html = ui.card({ title: "T", status: { label: "<Held>", tone: "nope" } });
    expect(html).toContain("border:2px solid #8dd7e7");
    expect(html).toContain("&lt;Held&gt;");
    expect(html).not.toContain("<img");
    expect(ui.card({ title: "T", status: { label: "Late", tone: "warn" } })).toContain(
      "border:2px solid #fcd34d",
    );
  });
});

describe("button", () => {
  it("is a dark pill for the main action and an outlined pill for the rest", () => {
    const main = ui.button({ href: "https://oceaniccoder.dev", label: "Pay now" });
    expect(main).toContain("border-radius:999px");
    expect(main).toContain("background:#04333b;color:#ffffff");
    const other = ui.button({
      href: "https://oceaniccoder.dev",
      label: "Later",
      variant: "secondary",
    });
    expect(other).toContain("border:1px solid #7a9094");
  });
});

describe("figure wrapping", () => {
  it("lets a long booking date wrap on phones", () => {
    const html = ui.card({
      title: "Booking details",
      highlight: "Thursday, 15 October 2026 at 10:00 AM",
    });
    expect(html).toContain("font-size:24px");
    expect(html).not.toContain('<span style="white-space:nowrap">Thursday');
  });
});

describe("heading font", () => {
  it("sets email titles in Ysabeau Office bold, as the old emails had", () => {
    const html = ui.heading({
      eyebrow: "New post",
      title: "Taking payments in Ghana with Paystack",
    });
    const h1 = html.slice(html.indexOf("<h1"), html.indexOf("</h1>"));
    expect(h1).toContain("font-family:'Ysabeau Office',");
    expect(h1).toContain("font-weight:700");
    expect(h1).toContain("Taking payments in Ghana with Paystack");
  });

  it("sets the label next to the icon in Ysabeau Office too", () => {
    const html = ui.heading({ eyebrow: "Booking confirmed", title: "x" });
    const label = html.slice(0, html.indexOf("<h1"));
    expect(label).toContain("font-family:'Ysabeau Office',");
    expect(label).not.toContain("Geist Mono");
    expect(label).toContain("Booking confirmed");
  });
});
