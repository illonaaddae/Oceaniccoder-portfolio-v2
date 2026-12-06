// Quote and payment emails. Each takes a pre-formatted view model from
// api/shared/quotes/views.js and returns { subject, html, text }.

const {
  C,
  esc,
  safeUrl,
  multiline,
  shell,
  heading,
  p,
  card,
  codeBlock,
  button,
  buttons,
  steps,
  notice,
  small,
  lines,
} = require("./ui");

const CLIENT_REASON = "OceanicCoder · Web and app development";
const ADMIN_REASON = "Sent to you as the OceanicCoder admin.";

function invoiceBlock(inv) {
  return card({
    title: "Amount due",
    status: { label: "Due", tone: "warn" },
    highlightLabel: inv.label,
    highlight: inv.amount,
    rows: [["Due", inv.dueDate]],
  });
}

// How the quote link opens (api/shared/quotes/access.js). v.linkOpens: this
// copy carries the one-time link code, so it opens straight away here.
// v.codeByEmail: it doesn't (an extra Email again address), so the page asks
// for a code, which goes to the client. Neither: the gate is off; say nothing.
function accessNote(v) {
  if (v.linkOpens)
    return "This link usually opens straight away. If you open it on another device, we'll email you a short code first.";
  if (v.codeByEmail)
    return `This link asks for a short code that we email to ${v.clientFirstName}.`;
  return "";
}

function quoteSent(v) {
  const updated = v.revision > 1;
  const subject = `${updated ? "Updated quote" : "Your quote"} from OceanicCoder: ${v.title}`;
  const html = shell({
    preview: `Quote ${v.quoteNumber} for ${v.title}, ${v.total}`,
    meta: { label: updated ? "Updated quote" : "Quote", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: updated ? "Updated quote" : "Your quote",
        title: v.title,
        intro: `Hi ${v.clientFirstName}, here is ${updated ? "the updated" : "your"} quote. It covers the scope, timeline and payment plan.`,
      }) +
      card({
        title: "Quote summary",
        highlightLabel: "Total",
        highlight: v.total,
        rows: [
          ["Payment plan", v.planSummary],
          ["Valid until", v.validUntil],
        ],
      }) +
      buttons(button({ href: v.link, label: "View your quote" })) +
      steps([
        "Open the quote and read the scope and terms",
        "Accept it by typing your name",
        v.singleStage ? "Pay in full to book your slot" : "Pay the deposit to book your slot",
      ]) +
      small([accessNote(v), "Questions? Reply to this email."].filter(Boolean).join("\n\n")),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Here is ${updated ? "the updated" : "your"} quote for ${v.title} (${v.quoteNumber}).`,
    `Total: ${v.total}`,
    `Payment plan: ${v.planSummary}`,
    `Valid until: ${v.validUntil}`,
    `View and accept it here: ${v.link}`,
    accessNote(v),
    "Questions? Reply to this email.",
  );
  return { subject, html, text };
}

function quoteAccepted(v) {
  // v.invoice is null when the quote has no payment stages; the invoice card,
  // pay button and invoice lines are then left out.
  const inv = v.invoice;
  // A one-stage quote is paid in full, so there is no deposit and no later stage.
  const one = Boolean(v.singleStage);
  const invoiceName = one ? "invoice" : "deposit invoice";
  const subject = inv
    ? `Quote accepted: your ${invoiceName} for ${v.title}`
    : `Quote accepted: ${v.title}`;
  const html = shell({
    meta: inv
      ? { label: "Invoice", number: inv.invoiceNumber }
      : { label: "Quote", number: v.quoteNumber },
    preview: inv
      ? `Thanks ${v.clientFirstName}. Your ${invoiceName} is ready.`
      : `Thanks ${v.clientFirstName}. We have your acceptance.`,
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Quote accepted",
        tone: "ok",
        title: "Thank you, we're on",
        intro: `Hi ${v.clientFirstName}, you accepted quote ${v.quoteNumber} as ${v.acceptedName}. ${
          inv
            ? one
              ? "The next step is payment."
              : "The next step is the deposit."
            : "We'll be in touch with the next steps."
        }`,
      }) +
      (inv
        ? invoiceBlock(inv) +
          buttons(
            button({ href: inv.payLink, label: one ? "Pay now" : "Pay the deposit" }),
            button({ href: inv.invoiceLink, label: "View invoice", variant: "secondary" }),
          )
        : "") +
      steps(
        one
          ? ["Pay the invoice", "We schedule the work and keep you updated"]
          : [
              "Pay the deposit",
              "We schedule the work and keep you updated",
              "Later stages are invoiced as the project reaches them",
            ],
      ) +
      small("You can open your quote again at any time:", {
        href: v.link,
        label: `View quote ${v.quoteNumber}`,
      }),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `You accepted quote ${v.quoteNumber} as ${v.acceptedName}. Thank you.`,
    inv
      ? `${one ? "Invoice" : "Deposit invoice"} ${inv.invoiceNumber}: ${inv.amount}, due ${inv.dueDate}.`
      : "",
    inv ? `Pay here: ${inv.payLink}` : "",
    inv ? `Invoice: ${inv.invoiceLink}` : "",
    `Your quote: ${v.link}`,
  );
  return { subject, html, text };
}

function quoteDecisionAlert(v) {
  const accepted = v.decision === "accepted";
  const subject = `${accepted ? "Accepted" : "Declined"}: ${v.quoteNumber} from ${v.clientName}`;
  const html = shell({
    preview: `${v.clientName} ${v.decision} ${v.quoteNumber} (${v.total})`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: accepted ? "Quote accepted" : "Quote declined",
        tone: accepted ? "ok" : "warn",
        title: `${v.clientName} ${v.decision} ${v.title}`,
      }) +
      card({
        title: "Summary",
        highlightLabel: "Total",
        highlight: v.total,
        rows: [
          ["Client", v.clientName],
          ["Email", v.clientEmail],
          ["Signed as", accepted ? v.acceptedName : ""],
        ],
      }) +
      (!accepted && v.reason ? notice({ tone: "warn", text: `Reason given: ${v.reason}` }) : "") +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    `${v.clientName} ${v.decision} ${v.quoteNumber} (${v.title}), total ${v.total}.`,
    accepted ? `Signed as: ${v.acceptedName}` : v.reason ? `Reason: ${v.reason}` : "",
    v.adminLink,
  );
  return { subject, html, text };
}

function paymentRequest(v) {
  const subject = `Invoice ${v.invoice.invoiceNumber}: ${v.invoice.label} for ${v.title}`;
  const html = shell({
    preview: `${v.invoice.label}: ${v.invoice.amount} due ${v.invoice.dueDate}`,
    meta: { label: "Invoice", number: v.invoice.invoiceNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Payment request",
        title: `${v.invoice.label} is ready`,
        intro: `Hi ${v.clientFirstName}, here is the next invoice for ${v.title}.`,
      }) +
      invoiceBlock(v.invoice) +
      card({
        rows: [
          ["Paid so far", v.paidSoFar],
          ["Balance after this payment", v.balanceAfter],
        ],
      }) +
      buttons(
        button({ href: v.invoice.payLink, label: "Pay now" }),
        button({ href: v.invoice.invoiceLink, label: "View invoice", variant: "secondary" }),
      ) +
      small("This email contains a fresh link to your quote. Older links no longer work."),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Invoice ${v.invoice.invoiceNumber} (${v.invoice.label}) for ${v.title}: ${v.invoice.amount}, due ${v.invoice.dueDate}.`,
    `Paid so far: ${v.paidSoFar}. Balance after this payment: ${v.balanceAfter}.`,
    `Pay here: ${v.invoice.payLink}`,
  );
  return { subject, html, text };
}

function paymentReceipt(v) {
  const subject = `Receipt: ${v.amount} received for ${v.title}`;
  const html = shell({
    preview: `We received ${v.amount}. Thank you.`,
    meta: { label: "Receipt", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Payment received",
        tone: "ok",
        title: "Thank you, payment received",
        intro: `Hi ${v.clientFirstName}, we've received your ${v.stageLabel.toLowerCase()} payment for ${v.title}.`,
      }) +
      card({
        title: "Payment summary",
        status: { label: "Paid", tone: "ok" },
        highlightLabel: v.stageLabel,
        highlight: v.amount,
        rows: [
          ["Method", v.method],
          ["Reference", v.reference],
          ["Date", v.paidAt],
          ["Remaining balance", v.complete ? "Fully paid" : v.balance],
        ],
      }) +
      (v.receiptLink
        ? buttons(button({ href: v.receiptLink, label: "View or print receipt" }))
        : "") +
      (v.complete
        ? notice({
            tone: "ok",
            text: "This quote is now fully paid. Thank you for working with OceanicCoder.",
          })
        : ""),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `We received ${v.amount} (${v.stageLabel}) for ${v.title}.`,
    `Method: ${v.method}. Reference: ${v.reference}. Date: ${v.paidAt}.`,
    v.complete ? "The quote is now fully paid." : `Remaining balance: ${v.balance}.`,
    v.receiptLink ? `Receipt: ${v.receiptLink}` : "",
  );
  return { subject, html, text };
}

function paymentAlert(v) {
  const problem = v.kind === "problem";
  const subject = problem
    ? `Action needed: payment problem on ${v.quoteNumber}`
    : `Paid: ${v.amount} from ${v.clientName} (${v.quoteNumber})`;
  const html = shell({
    preview: problem ? v.problem : `${v.clientName} paid ${v.amount}`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: problem ? "Payment problem" : "Payment received",
        tone: problem ? "danger" : "ok",
        title: problem ? "A payment needs your attention" : `${v.clientName} paid ${v.amount}`,
      }) +
      (problem ? notice({ tone: "danger", text: v.problem }) : "") +
      card({
        title: "Payment details",
        rows: [
          ["Quote", v.title],
          ["Stage", v.stageLabel],
          ["Amount", v.amount],
          ["Method", v.method],
          ["Reference", v.reference],
          ["Balance", v.balance],
        ],
      }) +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    problem
      ? `Payment problem on ${v.quoteNumber}: ${v.problem}`
      : `${v.clientName} paid ${v.amount} for ${v.stageLabel} on ${v.quoteNumber}.`,
    `Reference: ${v.reference}`,
    v.balance ? `Balance: ${v.balance}` : "",
    v.adminLink,
  );
  return { subject, html, text };
}

const PER = { month: "per month", year: "per year" };

// One maintenance plan: name and price per period on the card header, and
// what it includes as a tight list below.
/** The price a plan leads with: monthly, or yearly for an old yearly-only plan. */
function leadPrice(plan) {
  return plan.monthly
    ? { price: plan.monthly, per: PER.month }
    : { price: plan.yearly, per: PER.year };
}

/** "GHS 400.00 per month, or GHS 4,400.00 per year". */
function planPriceText(plan) {
  const lead = leadPrice(plan);
  const text = `${lead.price} ${lead.per}`;
  return plan.monthly && plan.yearly ? `${text}, or ${plan.yearly} ${PER.year}` : text;
}

function planCard(plan) {
  const items = plan.includes
    .map(
      (line) =>
        `<tr><td style="vertical-align:top;padding:0 8px 6px 0;color:${C.tealDark};font-size:14px;line-height:1.5">&bull;</td><td style="padding:0 0 6px;font-size:14px;line-height:1.5;color:${C.ink2}">${esc(line)}</td></tr>`,
    )
    .join("");
  const lead = leadPrice(plan);
  const yearly =
    plan.monthly && plan.yearly
      ? `<p style="margin:0 0 10px;font-size:14px;color:${C.ink3}">or ${esc(plan.yearly)} ${PER.year}</p>`
      : "";
  return card({
    title: plan.name,
    highlightLabel: lead.per,
    highlight: lead.price,
    body:
      yearly +
      (items ? `<table role="presentation" cellpadding="0" cellspacing="0">${items}</table>` : ""),
  });
}

function maintenanceOffer(v) {
  const free = v.freeEnds
    ? `Your free support period ${v.freeEnded ? "ended" : "ends"} on ${v.freeEnds}.`
    : "";
  const plan = free
    ? "After that, a plan keeps it safe, up to date and running well."
    : "A plan keeps it safe, up to date and running well.";
  const subject = free
    ? `Keeping ${v.title} running after your free support period`
    : `Keeping ${v.title} running after launch`;
  const whatsapp = v.whatsappLink
    ? ` or <a href="${esc(safeUrl(v.whatsappLink))}" style="color:${C.tealDark};font-weight:600">message me on WhatsApp</a>`
    : "";
  // With a plan link the client starts the plan themselves; without one
  // (no signing secret) they reply, as before.
  const start = v.planUrl
    ? buttons(button({ href: v.planUrl, label: "Choose a plan" })) +
      `<p style="margin:0">Questions? Reply to this email${whatsapp}.</p>`
    : `<p style="margin:0">Reply to this email${whatsapp} to start a plan.</p>`;
  const html = shell({
    preview: free || `Keeping ${v.title} running after launch`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance and support",
        title: "Thank you for launching with me",
        intro: `Hi ${v.clientFirstName}, ${v.title} is live. ${free ? `${free} ` : ""}${plan}`,
      }) +
      v.plans.map(planCard).join("") +
      (v.note
        ? `<p style="margin:0 0 16px;font-size:14px;color:${C.ink3}">${multiline(v.note)}</p>`
        : "") +
      start,
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Thank you for launching ${v.title} with me.`,
    free,
    plan,
    ...v.plans.map((p) =>
      [`${p.name}: ${planPriceText(p)}`, ...p.includes.map((l) => `  - ${l}`)].join("\n"),
    ),
    v.note,
    v.planUrl ? `Choose a plan: ${v.planUrl}` : "",
    v.planUrl
      ? `Questions? Reply to this email${v.whatsappLink ? ` or message me on WhatsApp (${v.whatsappLink})` : ""}.`
      : v.whatsappLink
        ? `Reply to this email or message me on WhatsApp (${v.whatsappLink}) to start a plan.`
        : "Reply to this email to start a plan.",
  );
  return { subject, html, text };
}

// The documents a client opens with an emailed code (shared/access). v.kind
// picks one; a view without it is a quote, whose views carry quoteNumber.
// Invoice and receipt views carry number. The receipt subject names no number
// (owner's wording, 2026-10-26).
const ACCESS_DOCS = {
  quote: { noun: "quote", label: "Quote", number: (v) => v.quoteNumber },
  invoice: { noun: "invoice", label: "Invoice", number: (v) => v.number },
  receipt: { noun: "receipt", label: "Receipt", number: (v) => v.number },
};
const accessDoc = (v) =>
  Object.hasOwn(ACCESS_DOCS, v.kind) ? ACCESS_DOCS[v.kind] : ACCESS_DOCS.quote;

// The code sent when a quote, invoice or receipt is opened in a browser that
// isn't signed in and the link's one-time link code is spent or missing. No
// link in it, so a forwarded or intercepted copy can't open the document by
// itself.
function accessCode(v) {
  const doc = accessDoc(v);
  const about = doc === ACCESS_DOCS.receipt ? "your receipt" : `${doc.noun} ${doc.number(v)}`;
  const subject = `${v.code} is your code for ${about}`;
  // A plain sentence first, so Gmail's "Copy code" and Apple's one-time-code
  // autofill find the code.
  const verification = `Your verification code is ${v.code}.`;
  const opened = `Someone opened your ${doc.noun} in a new browser. Here's your code:`;
  const ignore = "If it wasn't you, you can ignore this email.";
  const html = shell({
    preview: `${verification} It works for ${v.minutes} minutes.`,
    meta: { label: doc.label, number: doc.number(v) },
    reason: CLIENT_REASON,
    body:
      heading({ eyebrow: "Your code", title: `Open your ${doc.noun}`, intro: verification }) +
      p(`Hi ${v.clientFirstName}, ${opened.charAt(0).toLowerCase()}${opened.slice(1)}`) +
      codeBlock({ label: "Code", code: v.code }) +
      p(`It works for ${v.minutes} minutes.`) +
      small(ignore),
  });
  const text = [
    verification,
    `Hi ${v.clientFirstName},\n${opened}`,
    v.code,
    `It works for ${v.minutes} minutes.\n${ignore}`,
  ].join("\n\n");
  return { subject, html, text };
}

// How a locked quote or invoice is reset, and what the alert shows about it.
// Receipts have no alert of their own: their codes count against the quote,
// so they use the quote's, with v.reference naming the receipt.
const LOCKED_ALERTS = {
  quote: {
    number: (v) => v.quoteNumber,
    title: (blocked) => (blocked ? "Codes are blocked on a quote" : "A quote code was locked"),
    reset: "New link or Revise",
    advice:
      "If the client didn't ask for a code, the link may have been shared. Use New link on the quote to lock out every browser, then send the client the new link.",
    rows: (v) => [
      ["Client", v.clientName],
      ["Quote", v.title],
      ...(v.reference ? [["Receipt", v.reference]] : []),
      ["Date", v.lockedOn],
    ],
    about: (v) => [v.title, v.clientName, ...(v.reference ? [`receipt ${v.reference}`] : [])],
  },
  invoice: {
    number: (v) => v.number,
    title: (blocked) =>
      blocked ? "Codes are blocked on an invoice" : "An invoice code was locked",
    reset: "Reset access",
    advice:
      "If the client didn't ask for a code, the link may have been shared. Use Reset access on the invoice to sign out every browser; whoever opens the link next needs a code sent to the client.",
    rows: (v) => [
      ["Client", v.clientName],
      ["Invoice", v.number],
      ["Date", v.lockedOn],
    ],
    about: (v) => [v.clientName],
  },
};

// An invoice's unsigned (guessable) link reached its own five wrong codes:
// only that link is blocked (shared/access/core.js GUESSABLE_MAX_MISSES), so
// the owner is told the signed link still works and how to get it to the client.
function unsignedLinkBlockedAlert(v) {
  const a = LOCKED_ALERTS.invoice;
  const subject = `Codes blocked after 5 wrong tries on the unsigned link for ${v.number}`;
  const what = `Five wrong codes were entered on the unsigned link for invoice ${v.number}, so codes for that link are blocked for now.`;
  const effect = "The client's signed link still works.";
  const advice =
    "To be sure they can pay, resend the invoice from the dashboard so they get the signed link. Reset access also clears the block, but anyone guessing the number could block it again.";
  const html = shell({
    preview: what,
    meta: { label: "Invoice", number: v.number },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: "Invoice access",
        tone: "warn",
        title: "The unsigned link to an invoice is blocked",
        intro: `${what} ${effect}`,
      }) +
      card({ title: "Invoice", rows: a.rows(v) }) +
      notice({ tone: "warn", text: advice }) +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const when = [v.clientName, v.lockedOn].filter(Boolean).join(", ");
  const text = lines(what, effect, advice, `${when}.`, v.adminLink);
  return { subject, html, text };
}

// Two cases: one code locked after five wrong tries, or (blocked) the
// document's fifteenth wrong code, after which no code is sent or checked
// until it is reset.
function accessLockedAlert(v) {
  if (v.kind === "invoice" && v.linkBlocked) return unsignedLinkBlockedAlert(v);
  const kind = v.kind === "invoice" ? "invoice" : "quote";
  const a = LOCKED_ALERTS[kind];
  const doc = ACCESS_DOCS[kind];
  const number = a.number(v);
  const subject = v.blocked
    ? `Codes blocked after 15 wrong tries on ${number}`
    : `Code locked after 5 wrong tries on ${number}`;
  const what = v.blocked
    ? `Fifteen wrong codes have been entered for ${number}.`
    : `Five wrong codes were entered for ${number}.`;
  const effect = v.blocked
    ? `No more codes will be sent or accepted on this link until you use ${a.reset}.`
    : "That code no longer works, and a new one goes only to the client's email.";
  const html = shell({
    preview: what,
    meta: { label: doc.label, number },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: `${doc.label} access`,
        tone: v.blocked ? "danger" : "warn",
        title: a.title(v.blocked),
        intro: `${what} ${effect}`,
      }) +
      card({ title: doc.label, rows: a.rows(v) }) +
      notice({ tone: "warn", text: a.advice }) +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    `${what.slice(0, -1)} (${a.about(v).join(", ")}) on ${v.lockedOn}.`,
    effect,
    a.advice,
    v.adminLink,
  );
  return { subject, html, text };
}

// Maintenance plan emails. Views come from views.planEmailView: amounts and
// dates are formatted, and the card shows only its brand and last 4 digits.

const payingBy = (v) =>
  v.method === "card" ? "Card, charged automatically" : `Invoice, paid each ${v.period}`;

const manage = (v) =>
  v.planUrl ? buttons(button({ href: v.planUrl, label: "Manage your plan" })) : "";

const termsLine = (v) =>
  small("How plans are billed and cancelled:", { href: v.termsUrl, label: "Plan terms" });

const nextLine = (v) =>
  v.card
    ? `Your card ending ${v.card.last4} will be charged ${v.amount} on ${v.nextOn}.`
    : `I'll email you an invoice for ${v.amount} before ${v.nextOn}.`;

const MOVED_TO_INVOICE =
  "Your bank doesn't allow repeat charges on this card, so I'll email you an invoice before each payment instead.";

function planScheduled(v) {
  const subject = `Your ${v.planName} plan starts on ${v.startsOn}`;
  const firstPay = `On ${v.startsOn} I'll email you a link to pay your first ${v.period}.`;
  const cardNote =
    v.method === "card" ? " Paying by card saves it for the automatic payments after that." : "";
  const html = shell({
    preview: subject,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        title: "Your plan is set up",
        intro: `Hi ${v.clientFirstName}, thank you for choosing ${v.planName} for ${v.title}.`,
      }) +
      card({
        title: v.planName,
        highlightLabel: `per ${v.period}`,
        highlight: v.amount,
        rows: [
          ["Starts", v.startsOn],
          ["Paying by", payingBy(v)],
        ],
      }) +
      p(firstPay + cardNote) +
      manage(v) +
      termsLine(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Thank you for choosing ${v.planName} (${v.amount} per ${v.period}) for ${v.title}.`,
    firstPay + cardNote,
    v.planUrl ? `Manage your plan: ${v.planUrl}` : "",
    `Plan terms: ${v.termsUrl}`,
  );
  return { subject, html, text };
}

function planReceipt(v) {
  const subject = `Receipt: ${v.planName} plan, ${v.amount}`;
  const covers = v.covers || `${v.startsOn} to ${v.paidThrough}`;
  const cancel = "You can cancel at any time from your plan page; you won't be charged again.";
  const html = shell({
    preview: `We received ${v.amount}. Your ${v.planName} plan is active.`,
    meta: { label: "Receipt", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Payment received",
        tone: "ok",
        title: "Thank you, your plan is active",
        intro: `Hi ${v.clientFirstName}, we've received your ${v.planName} payment for ${v.title}.`,
      }) +
      card({
        title: "Payment summary",
        status: { label: "Paid", tone: "ok" },
        highlightLabel: `${v.planName}, per ${v.period}`,
        highlight: v.amount,
        rows: [
          ["Covers", covers],
          ["Reference", v.reference],
          ["Date", v.paidAt],
        ],
      }) +
      (v.movedToInvoice ? notice({ tone: "info", text: MOVED_TO_INVOICE }) : "") +
      p(nextLine(v)) +
      p(cancel) +
      manage(v) +
      termsLine(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `We received ${v.amount} for your ${v.planName} plan (${v.title}). It covers ${covers}.`,
    `Reference: ${v.reference}. Date: ${v.paidAt}.`,
    v.movedToInvoice ? MOVED_TO_INVOICE : "",
    nextLine(v),
    cancel,
    v.planUrl ? `Manage your plan: ${v.planUrl}` : "",
    `Plan terms: ${v.termsUrl}`,
  );
  return { subject, html, text };
}

function planCancelled(v) {
  const subject = `Your ${v.planName} plan is cancelled`;
  const body = v.endedNow
    ? "Your plan has ended and you won't be charged."
    : `Your plan keeps running until ${v.paidThrough}, and you won't be charged again.`;
  const html = shell({
    preview: body,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        title: "Your plan is cancelled",
        intro: `Hi ${v.clientFirstName}, your ${v.planName} plan for ${v.title} is cancelled.`,
      }) +
      p(body) +
      p("You can start a plan again at any time from your plan page.") +
      manage(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Your ${v.planName} plan for ${v.title} is cancelled.`,
    body,
    v.planUrl ? `Start again any time: ${v.planUrl}` : "",
  );
  return { subject, html, text };
}

function planNewAlert(v) {
  const subject = `New maintenance plan: ${v.clientName}, ${v.planName}`;
  const html = shell({
    preview: `${v.clientName} chose ${v.planName}`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        tone: "ok",
        title: `${v.clientName} chose ${v.planName}`,
      }) +
      card({
        title: "Plan details",
        rows: [
          ["Quote", v.title],
          ["Price", `${v.amount} per ${v.period}`],
          ["Paying by", payingBy(v)],
          ["Starts", v.startsOn],
        ],
      }) +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    `${v.clientName} chose ${v.planName} for ${v.title} (${v.quoteNumber}).`,
    `${v.amount} per ${v.period}, ${payingBy(v).toLowerCase()}, starting ${v.startsOn}.`,
    v.adminLink,
  );
  return { subject, html, text };
}

function planPaymentAlert(v) {
  const subject = `Maintenance payment: ${v.clientName}, ${v.amount}`;
  const html = shell({
    preview: `${v.clientName} paid ${v.amount} for ${v.planName}`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: "Payment received",
        tone: "ok",
        title: `${v.clientName} paid ${v.amount}`,
      }) +
      (v.movedToInvoice
        ? notice({
            tone: "info",
            text: "The card can't be charged again, so the plan moved to invoices.",
          })
        : "") +
      card({
        title: "Payment details",
        rows: [
          ["Plan", `${v.planName}, per ${v.period}`],
          ["Covers", v.covers || `${v.startsOn} to ${v.paidThrough}`],
          ["Reference", v.reference],
          ["Card", v.card ? `${v.card.brand} ending ${v.card.last4}` : "None saved"],
        ],
      }) +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    `${v.clientName} paid ${v.amount} for ${v.planName} on ${v.quoteNumber}.`,
    `Covers ${v.covers || `${v.startsOn} to ${v.paidThrough}`}. Reference: ${v.reference}.`,
    v.movedToInvoice ? "The card can't be charged again, so the plan moved to invoices." : "",
    v.adminLink,
  );
  return { subject, html, text };
}

// The daily billing run's emails (billingRun.js). Every one links to the
// plan page, where the client pays by card or Mobile Money.

const payButton = (v, label) => (v.planUrl ? buttons(button({ href: v.planUrl, label })) : "");
const BANK = "To pay by bank transfer instead, reply to this email.";
const saveCardNote = (v) =>
  v.method === "card" && !v.card
    ? "Paying by card saves it for the automatic payments after this."
    : "";

function planFirstPay(v) {
  const subject = `Pay your first ${v.period}: ${v.planName} plan, ${v.amount}`;
  const ask = `Your ${v.planName} plan for ${v.title} starts today. Pay your first ${v.period} to start it.`;
  const note = saveCardNote(v);
  const html = shell({
    preview: ask,
    meta: { label: "Invoice", number: v.invoiceNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        title: `Pay your first ${v.period}`,
        intro: `Hi ${v.clientFirstName}, ${ask.charAt(0).toLowerCase()}${ask.slice(1)}`,
      }) +
      card({
        title: v.planName,
        highlightLabel: `First ${v.period}`,
        highlight: v.amount,
        rows: [
          ["Invoice", v.invoiceNumber],
          ["Paying by", payingBy(v)],
        ],
      }) +
      payButton(v, `Pay ${v.amount}`) +
      (note ? p(note) : "") +
      termsLine(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    ask,
    `Amount: ${v.amount}. Invoice ${v.invoiceNumber}.`,
    note,
    v.planUrl ? `Pay here: ${v.planUrl}` : "",
    `Plan terms: ${v.termsUrl}`,
  );
  return { subject, html, text };
}

function planInvoice(v) {
  const subject = `Invoice: ${v.planName} plan, ${v.amount} due ${v.dueOn}`;
  const note = saveCardNote(v);
  const html = shell({
    preview: `${v.amount} for your ${v.planName} plan, due ${v.dueOn}`,
    meta: { label: "Invoice", number: v.invoiceNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        title: `Your next ${v.period} is due ${v.dueOn}`,
        intro: `Hi ${v.clientFirstName}, here is the invoice for your ${v.planName} plan for ${v.title}.`,
      }) +
      card({
        title: "Invoice",
        highlightLabel: `${v.planName}, per ${v.period}`,
        highlight: v.amount,
        rows: [
          ["Invoice", v.invoiceNumber],
          ["Due", v.dueOn],
        ],
      }) +
      payButton(v, `Pay ${v.amount}`) +
      p(note || "Pay by card or Mobile Money on your plan page.") +
      small(BANK) +
      termsLine(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Invoice ${v.invoiceNumber}: ${v.amount} for your ${v.planName} plan (${v.title}), due ${v.dueOn}.`,
    note,
    v.planUrl ? `Pay here: ${v.planUrl}` : "",
    BANK,
    `Plan terms: ${v.termsUrl}`,
  );
  return { subject, html, text };
}

const MISSED_WHY = {
  declined: (v) =>
    v.card
      ? `We couldn't charge your card ending ${v.card.last4} for your ${v.planName} plan.`
      : `We couldn't charge your card for your ${v.planName} plan.`,
  expired: (v) =>
    v.card
      ? `Your card ending ${v.card.last4} has expired, so we couldn't charge it for your ${v.planName} plan.`
      : `Your card has expired, so we couldn't charge it for your ${v.planName} plan.`,
  unpaid: (v) => `We haven't received the payment for your ${v.planName} plan, due ${v.dueOn}.`,
};
const missedWhy = (v) => (MISSED_WHY[v.reason] || MISSED_WHY.unpaid)(v);
const stopLine = (v) => `Please pay ${v.amount} by ${v.stopsOn}, or the plan stops on that day.`;

function planMissed(v) {
  const cardProblem = v.reason === "declined" || v.reason === "expired";
  const subject = cardProblem
    ? `We couldn't charge your card: ${v.planName} plan`
    : `Payment missed: ${v.planName} plan`;
  const why = missedWhy(v);
  const html = shell({
    preview: why,
    meta: { label: "Invoice", number: v.invoiceNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        tone: "warn",
        title: "Your payment is missing",
        intro: `Hi ${v.clientFirstName}, ${why.charAt(0).toLowerCase()}${why.slice(1)}`,
      }) +
      p(stopLine(v)) +
      payButton(v, `Pay ${v.amount}`) +
      p("You can pay by card or Mobile Money on your plan page.") +
      small(BANK) +
      termsLine(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    why,
    stopLine(v),
    v.planUrl ? `Pay here: ${v.planUrl}` : "",
    BANK,
  );
  return { subject, html, text };
}

function planReminder(v) {
  const what = v.firstPeriod ? `your first ${v.period}` : `your ${v.planName} plan`;
  const subject = `Reminder: pay ${v.amount} for ${v.firstPeriod ? `your ${v.planName} plan` : what}`;
  const html = shell({
    preview: stopLine(v),
    meta: { label: "Invoice", number: v.invoiceNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Reminder",
        tone: "warn",
        title: `${v.amount} is still due`,
        intro: `Hi ${v.clientFirstName}, this is a reminder to pay ${what} for ${v.title}.`,
      }) +
      p(stopLine(v)) +
      payButton(v, `Pay ${v.amount}`) +
      small(BANK),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `A reminder to pay ${what} for ${v.title}: ${v.amount}.`,
    stopLine(v),
    v.planUrl ? `Pay here: ${v.planUrl}` : "",
    BANK,
  );
  return { subject, html, text };
}

function planStopped(v) {
  const subject = `Your ${v.planName} plan has stopped`;
  const body =
    "We didn't receive the payment, so your plan has stopped and nothing more will be charged.";
  const html = shell({
    preview: body,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: CLIENT_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        title: "Your plan has stopped",
        intro: `Hi ${v.clientFirstName}, your ${v.planName} plan for ${v.title} has stopped.`,
      }) +
      p(body) +
      p("You can start a plan again at any time from your plan page.") +
      manage(v),
  });
  const text = lines(
    `Hi ${v.clientFirstName},`,
    `Your ${v.planName} plan for ${v.title} has stopped.`,
    body,
    v.planUrl ? `Start again any time: ${v.planUrl}` : "",
  );
  return { subject, html, text };
}

const OWNER_WHY = {
  declined: "The card was declined.",
  expired: "The saved card has expired.",
  unpaid: "The invoice wasn't paid by its due date.",
};

function planMissedAlert(v) {
  const subject = `Maintenance payment missed: ${v.clientName}, ${v.amount}`;
  const why = OWNER_WHY[v.reason] || OWNER_WHY.unpaid;
  const html = shell({
    preview: `${v.clientName}: ${why}`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: "Payment missed",
        tone: "warn",
        title: `${v.clientName} hasn't paid ${v.amount}`,
      }) +
      card({
        title: "Plan details",
        rows: [
          ["Plan", `${v.planName}, per ${v.period}`],
          ["Why", why],
          ["Invoice", v.invoiceNumber],
          ["Stops on", v.stopsOn],
        ],
      }) +
      p("The client has a pay link and gets reminders on days 3 and 6.") +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    `${v.clientName} hasn't paid ${v.amount} for ${v.planName} on ${v.quoteNumber}.`,
    why,
    `The plan stops on ${v.stopsOn} if unpaid.`,
    v.adminLink,
  );
  return { subject, html, text };
}

function planStoppedAlert(v) {
  const subject = `Maintenance plan stopped: ${v.clientName}, ${v.planName}`;
  const html = shell({
    preview: `${v.clientName}'s ${v.planName} plan stopped after a week unpaid`,
    meta: { label: "Quote", number: v.quoteNumber },
    reason: ADMIN_REASON,
    body:
      heading({
        eyebrow: "Maintenance plan",
        tone: "warn",
        title: `${v.clientName}'s plan has stopped`,
      }) +
      p(
        `${v.amount} for ${v.planName} went unpaid for a week, so the plan stopped. The client can start again from the same link.`,
      ) +
      buttons(button({ href: v.adminLink, label: "Open the dashboard" })),
  });
  const text = lines(
    `${v.clientName}'s ${v.planName} plan on ${v.quoteNumber} has stopped: ${v.amount} went unpaid for a week.`,
    v.adminLink,
  );
  return { subject, html, text };
}

module.exports = {
  planFirstPay,
  planInvoice,
  planMissed,
  planReminder,
  planStopped,
  planMissedAlert,
  planStoppedAlert,
  accessCode,
  planScheduled,
  planReceipt,
  planCancelled,
  planNewAlert,
  planPaymentAlert,
  accessLockedAlert,
  maintenanceOffer,
  quoteSent,
  quoteAccepted,
  quoteDecisionAlert,
  paymentRequest,
  paymentReceipt,
  paymentAlert,
};
