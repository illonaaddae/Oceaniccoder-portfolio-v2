import { describe, it, expect } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { CodePrivacy } from "./CodeLegal";

// Each section heading starts with its number, hidden from screen readers.
const sectionTitle = (h: HTMLElement) => h.textContent?.replace(/^\d+/, "");

const renderPage = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={["/privacy"]}>
        <CodePrivacy />
      </MemoryRouter>
    </HelmetProvider>,
  );

describe("CodePrivacy", () => {
  it("has one h1 and a section heading for each topic", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const sections = screen.getAllByRole("heading", { level: 2 }).map(sectionTitle);
    expect(sections).toEqual([
      "Who we are",
      "When you visit the site",
      "Forms you fill in",
      "Quotes and payments",
      "Emails and text messages",
      "Chat assistant",
      "Blog reads and reactions",
      "Where your data is stored and who processes it",
      "How long we keep data, and your rights",
      "Changes to this notice",
    ]);
  });

  it("gives a working contact email", () => {
    renderPage();
    const who = screen.getByRole("region", { name: "Who we are" });
    expect(within(who).getByRole("link", { name: "hello@oceaniccoder.dev" })).toHaveAttribute(
      "href",
      "mailto:hello@oceaniccoder.dev",
    );
  });

  it("states the analytics promises", () => {
    renderPage();
    const visiting = screen.getByRole("region", { name: "When you visit the site" });
    expect(
      within(visiting).getByText(/We use no tracking or advertising cookies/),
    ).toBeInTheDocument();
    expect(within(visiting).getByText(/don't store your IP address/)).toBeInTheDocument();
    expect(within(visiting).getByText(/deleted automatically after 90 days/)).toBeInTheDocument();
    expect(
      within(visiting).getByText(/Do Not Track or Global Privacy Control/),
    ).toBeInTheDocument();
    expect(within(visiting).getByText(/quotes, payment pages and receipts/)).toBeInTheDocument();
  });

  it("names Act 843, the processors and the last-updated date", () => {
    renderPage();
    expect(screen.getByText(/Data Protection Act, 2012 \(Act 843\)/)).toBeInTheDocument();
    const processors = screen.getByRole("region", {
      name: "Where your data is stored and who processes it",
    });
    for (const name of ["Microsoft Azure", "Cloudflare", "Paystack", "Resend", "OpenAI"]) {
      expect(within(processors).getByText(name)).toBeInTheDocument();
    }
    expect(within(processors).queryByText("Appwrite")).not.toBeInTheDocument();
    expect(screen.getByText("13 December 2026").closest("p")).toHaveTextContent(
      "Last updated 13 December 2026",
    );
  });

  it("does not claim registration with the Data Protection Commission", () => {
    renderPage();
    expect(document.body.textContent).not.toMatch(/registered/i);
  });

  // Every visitor form sends a Turnstile token that /api/submit checks with
  // Cloudflare, so the notice must say so, and say it only where it happens.
  it("discloses the Turnstile spam check, what it sends and that the IP isn't saved", () => {
    renderPage();
    const forms = screen.getByRole("region", { name: "Forms you fill in" });
    expect(
      within(forms).getByText(
        /contact, booking, inquiry, comment, testimonial and newsletter forms\s+use Cloudflare Turnstile, and so does the chat assistant/,
      ),
    ).toBeInTheDocument();
    expect(
      within(forms).getByText(/sends the result and your IP\s+address to Cloudflare/),
    ).toBeInTheDocument();
    // Turnstile contacts Cloudflare before the form is sent, not only on send.
    expect(
      within(forms).getByText(
        /Before you send one of these\s+forms, or when the chat assistant asks for the check, your browser loads Turnstile/,
      ),
    ).toBeInTheDocument();
    expect(within(forms).getByText(/and never saves it/)).toBeInTheDocument();
    const processors = screen.getByRole("region", {
      name: "Where your data is stored and who processes it",
    });
    expect(within(processors).getByText(/runs the spam check/)).toBeInTheDocument();
    // Pinned counts. Turnstile: twice in the forms section, once in the
    // processor list. Cloudflare: three times in the forms section, once in
    // front of Paystack's checkout, and twice in the processor section (the
    // list and the transfers). A new mention needs a matching change in the code.
    expect(processors.textContent).toMatch(
      /Email hello@oceaniccoder\.dev to ask how these transfers are protected/,
    );
    expect(document.body.textContent?.match(/turnstile/gi)).toHaveLength(3);
    expect(document.body.textContent?.match(/cloudflare/gi)).toHaveLength(6);
    const quotes = screen.getByRole("region", { name: "Quotes and payments" });
    expect(
      within(quotes).getByText(/Cloudflare, which\s+protects Paystack's servers/),
    ).toBeInTheDocument();
  });

  it("says where Azure stores each kind of data and names the transfer countries", () => {
    renderPage();
    const processors = screen.getByRole("region", {
      name: "Where your data is stored and who processes it",
    });
    expect(
      within(processors).getByText(
        /payment records and page-view records are kept in Azure Cosmos DB in\s+its Central US region, in the United States/,
      ),
    ).toBeInTheDocument();
    expect(
      within(processors).getByText(
        /uploaded photos\s+are kept in Azure Blob Storage in its West Europe region, in the Netherlands/,
      ),
    ).toBeInTheDocument();
    expect(within(processors).getByText(/through the site's forms/)).toBeInTheDocument();
    expect(within(processors).getByText(/Appwrite in Frankfurt,\s+Germany/)).toBeInTheDocument();
    expect(
      within(processors).getByText(
        /Microsoft Azure stores it in\s+the United States and the Netherlands\. Cloudflare, Resend, OpenAI, Google, YouTube, Loom\s+and Zoom are based in the United States, Paystack in Nigeria and Africa's Talking in\s+Kenya/,
      ),
    ).toBeInTheDocument();
  });

  it("says contact messages are emailed to us through Resend, with nothing sent back", () => {
    renderPage();
    const forms = screen.getByRole("region", { name: "Forms you fill in" });
    expect(within(forms).getByText(/email them to ourselves through\s+Resend/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/web3forms/i);
    const email = screen.getByRole("region", { name: "Emails and text messages" });
    expect(
      within(email).getByText(/alerts of new messages we send to ourselves/),
    ).toBeInTheDocument();
    expect(within(email).getByText(/don't track whether you open our emails/)).toBeInTheDocument();
  });

  it("promises commenters' emails stay private, without a hedge", () => {
    renderPage();
    const forms = screen.getByRole("region", { name: "Forms you fill in" });
    expect(
      within(forms).getByText(/never shown publicly or sent to other visitors/),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/leave it blank/i);
  });

  it("lists the testimonial form's fields and that submissions wait for approval", () => {
    renderPage();
    const forms = screen.getByRole("region", { name: "Forms you fill in" });
    // KindWords sends name, role, company, text and a photo: no rating.
    expect(within(forms).getByText(/testimonial text and\s+an optional photo/)).toBeInTheDocument();
    expect(forms.textContent).not.toMatch(/rating/i);
    expect(within(forms).getByText(/stay off the site until we approve them/)).toBeInTheDocument();
  });

  it("describes the quote sign-in cookie and code, and never says no cookies", () => {
    renderPage();
    expect(document.body.textContent).not.toMatch(/no cookies/i);
    const quotes = screen.getByRole("region", { name: "Quotes and payments" });
    expect(
      within(quotes).getByText(/email a 6-digit code to the address on the/),
    ).toBeInTheDocument();
    expect(within(quotes).getByText(/signed in to that quote for 30 days/)).toBeInTheDocument();
    expect(within(quotes).getByText(/revised or its link is replaced/)).toBeInTheDocument();
    expect(
      within(quotes).getByText(/wrong codes are kept until the quote is\s+revised/),
    ).toBeInTheDocument();
    expect(
      within(quotes).getByText(/code requests and code entries are deleted within two days/),
    ).toBeInTheDocument();
    expect(within(quotes).getByText(/IP address is used in\s+memory/)).toBeInTheDocument();
    expect(within(quotes).getByText(/random\s+marker, kept for up to 47 days/)).toBeInTheDocument();
    expect(
      within(quotes).getByText(/Cloudflare, which\s+protects Paystack's servers/),
    ).toBeInTheDocument();
    const visiting = screen.getByRole("region", { name: "When you visit the site" });
    expect(
      within(visiting).getByText(/reference to that code in session storage/),
    ).toBeInTheDocument();
  });

  it("describes the invoice sign-in cookie, the code emails and the IP use", () => {
    renderPage();
    expect(document.body.textContent).toMatch(
      /we set a sign-in cookie for each quote,\s+invoice or receipt you open/,
    );
    const visiting = screen.getByRole("region", { name: "When you visit the site" });
    expect(
      within(visiting).getByText(
        /The only cookies we set are the quote, invoice and receipt sign-in/,
      ),
    ).toBeInTheDocument();
    expect(
      within(visiting).getByText(/code to open a quote, an invoice or a receipt, the page keeps/),
    ).toBeInTheDocument();
    const quotes = screen.getByRole("region", { name: "Quotes and payments" });
    const invoices = within(quotes).getByText(/Invoice payment pages work the same way/);
    for (const claim of [
      /we send a 6-digit code to the email address on the invoice/,
      /signed in to that invoice for 30 days/,
      /reset access to the invoice or its email address changes/,
      /IP address is used the same way, in memory only/,
      /code request and entry records within two days/,
      /wrong-code counts until access to the invoice is reset/,
      /used sign-in link markers for up to 47 days/,
      /open the page from the link in a recent invoice email/,
    ])
      expect(invoices.textContent).toMatch(claim);
  });

  it("describes the receipt sign-in cookie and that a quote sign-in opens its receipts", () => {
    renderPage();
    const quotes = screen.getByRole("region", { name: "Quotes and payments" });
    const receipts = within(quotes).getByText(/Receipt pages work the same way too/);
    for (const claim of [
      /signed in to the quote opens its\s+receipts straight away/,
      /6-digit code to the email address on the\s+quote/,
      /signed in to that receipt for 30 days/,
      /quote is revised, its link is replaced or its email address changes/,
    ])
      expect(receipts.textContent).toMatch(claim);
  });

  it("says the sign-in cookies are needed for the pages to work, so no consent is asked", () => {
    renderPage();
    const quotes = screen.getByRole("region", { name: "Quotes and payments" });
    const needed = /is needed for the page to work, so we don't ask for consent to set it/g;
    expect(quotes.textContent?.match(needed)).toHaveLength(3);
    expect(within(quotes).getByText(/signed in to that quote for 30 days/).textContent).toMatch(
      needed,
    );
    expect(within(quotes).getByText(/signed in to that invoice for 30 days/).textContent).toMatch(
      needed,
    );
    expect(within(quotes).getByText(/signed in to that receipt for 30 days/).textContent).toMatch(
      needed,
    );
  });

  it("lists the one-time access codes among the emails sent through Resend", () => {
    renderPage();
    const email = screen.getByRole("region", { name: "Emails and text messages" });
    expect(email.textContent).toMatch(/receipts, one-time access codes, the newsletter/);
  });

  it("chat section matches the assistant", () => {
    renderPage();
    const chat = screen.getByRole("region", { name: "Chat assistant" });
    const text = chat.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("latest 12 messages");
    expect(text).toContain("1,000 characters");
    expect(text).toContain("until you close the tab or clear it");
    expect(text).toContain("daily total");
    expect(text).toContain("per minute");
    expect(text).toContain("kept in memory, not stored");
    expect(text).not.toContain("The only thing we count");
    expect(text).not.toContain("20 messages");
    expect(text).not.toContain("2,000");
  });

  // api/shared/counters.js: __Secure-oc_visitor, a year, Path=/api/counters,
  // HttpOnly. src/services/api/visitor.ts skips it under DNT/GPC unless reacting.
  it("describes the blog visitor cookie as the code sets it", () => {
    renderPage();
    const visiting = screen.getByRole("region", { name: "When you visit the site" });
    expect(visiting.textContent).toMatch(/and the blog visitor cookie described under/);
    const blog = screen.getByRole("region", { name: "Blog reads and reactions" });
    const text = blog.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("__Secure-oc_visitor");
    expect(text).toContain("count each reader of a post once");
    expect(text).toContain("lasts one year");
    expect(text).toContain("only to our view and reaction counters");
    expect(text).toContain("scripts on the page can't read it");
    expect(text).toContain("don't set the cookie when you read");
    expect(text).not.toMatch(/your browser creates a random id/);
  });

  it("says Do Not Track and Global Privacy Control stop every count", () => {
    renderPage();
    const visiting = screen.getByRole("region", { name: "When you visit the site" });
    const text = visiting.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("we count nothing at all, not even anonymously");
    expect(text).toContain("isn't added to the site's visit count");
    expect(text).toContain("your blog reads aren't counted");
  });

  it("points newsletter readers to the unsubscribe link", () => {
    renderPage();
    const email = screen.getByRole("region", { name: "Emails and text messages" });
    expect(email.textContent).toMatch(/unsubscribe link at the bottom of each newsletter/);
  });

  // index.html loads no Google Fonts; only the admin dashboard (AppShell) and the emails do.
  it("doesn't say visitors load fonts from Google", () => {
    renderPage();
    const processors = screen.getByRole("region", {
      name: "Where your data is stored and who processes it",
    });
    expect(processors.textContent).toMatch(/pages use fonts served from our own host/);
    expect(processors.textContent).toMatch(
      /dashboard and our emails load their fonts from Google Fonts/,
    );
    expect(processors.textContent).not.toMatch(/which your browser loads from Google/);
  });

  it("sets the document title", async () => {
    renderPage();
    await waitFor(() => expect(document.title).toBe("Privacy · Illona Addae"));
  });
});
