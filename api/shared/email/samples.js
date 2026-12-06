// Sample data for every quote email: drives the Emails preview tab, the
// "send test to me" button and the template tests.

const T = require("./quoteEmails");

const invoice = {
  invoiceNumber: "Q-2026-0007-INV-1",
  label: "Deposit (60%)",
  amount: "GHS 6,000.00",
  dueDate: "17 Oct 2026",
  payLink: "https://oceaniccoder.dev/q/sample-token/pay/deposit",
  invoiceLink: "https://oceaniccoder.dev/q/sample-token/invoice/deposit",
};

// Each entry names the template it renders and the view model it is given.
// One plan view, as views.planEmailView builds it, for every plan email.
function planSamples() {
  const view = {
    clientFirstName: "Kofi",
    clientName: "Kofi Mensah",
    quoteNumber: "Q-2026-0007",
    title: "Online store with Paystack checkout",
    planName: "Care",
    period: "month",
    amount: "GHS 400.00",
    startsOn: "20 Dec 2026",
    paidThrough: "20 Jan 2027",
    nextOn: "20 Jan 2027",
    method: "card",
    card: { brand: "visa", last4: "4081" },
    movedToInvoice: false,
    endedNow: false,
    planUrl: "https://oceaniccoder.dev/plan/q1?s=sample-signature-0000000000000000",
    termsUrl: "https://oceaniccoder.dev/maintenance-terms",
    adminLink: "https://oceaniccoder.dev/admin/dashboard",
    reference: "Q-2026-0007-M1-1-ABCDEFGH",
    paidAt: "20 Dec 2026",
    covers: "20 Dec 2026 to 20 Jan 2027",
    firstPeriod: false,
    dueOn: "20 Jan 2027",
    invoiceNumber: "Q-2026-0007-M1-2",
    stopsOn: "28 Jan 2027",
    reason: "",
  };
  const scheduled = {
    ...view,
    paidThrough: "",
    nextOn: "20 Dec 2026",
    card: null,
    reference: "",
    paidAt: "",
  };
  return {
    planScheduled: { template: "planScheduled", view: scheduled },
    planReceipt: { template: "planReceipt", view },
    planCancelled: { template: "planCancelled", view },
    planNewAlert: { template: "planNewAlert", view: scheduled },
    planPaymentAlert: { template: "planPaymentAlert", view },
    planFirstPay: {
      template: "planFirstPay",
      view: { ...scheduled, firstPeriod: true, invoiceNumber: "Q-2026-0007-M1-1" },
    },
    planInvoice: { template: "planInvoice", view: { ...view, method: "invoice", card: null } },
    planMissed: { template: "planMissed", view: { ...view, reason: "declined" } },
    planReminder: { template: "planReminder", view: { ...view, reason: "declined" } },
    planStopped: { template: "planStopped", view },
    planMissedAlert: { template: "planMissedAlert", view: { ...view, reason: "declined" } },
    planStoppedAlert: { template: "planStoppedAlert", view },
  };
}

const SAMPLE_VIEWS = {
  quoteSent: {
    template: "quoteSent",
    view: {
      clientFirstName: "Kofi",
      quoteNumber: "Q-2026-0007",
      revision: 1,
      title: "Online store with Paystack checkout",
      total: "GHS 10,000.00",
      validUntil: "24 Oct 2026",
      planSummary: "60% deposit, 40% balance",
      link: "https://oceaniccoder.dev/q/sample-token",
      linkOpens: true,
    },
  },
  quoteAccepted: {
    template: "quoteAccepted",
    view: {
      clientFirstName: "Kofi",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      acceptedName: "Kofi Mensah",
      invoice,
      link: "https://oceaniccoder.dev/q/sample-token",
    },
  },
  quoteDecisionAlert: {
    template: "quoteDecisionAlert",
    view: {
      decision: "accepted",
      clientName: "Kofi Mensah",
      clientEmail: "kofi@example.com",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      total: "GHS 10,000.00",
      acceptedName: "Kofi Mensah",
      reason: "",
      adminLink: "https://oceaniccoder.dev/admin/dashboard",
    },
  },
  paymentRequest: {
    template: "paymentRequest",
    view: {
      clientFirstName: "Kofi",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      invoice: {
        ...invoice,
        invoiceNumber: "Q-2026-0007-INV-2",
        label: "Balance (40%)",
        amount: "GHS 4,000.00",
      },
      paidSoFar: "GHS 6,000.00",
      balanceAfter: "GHS 0.00",
    },
  },
  paymentReceipt: {
    template: "paymentReceipt",
    view: {
      clientFirstName: "Kofi",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      stageLabel: "Deposit",
      amount: "GHS 6,000.00",
      method: "Mobile Money",
      reference: "Q-2026-0007-1-K7Q2X9PL",
      paidAt: "11 Oct 2026",
      receiptLink: "https://oceaniccoder.dev/receipt/Q-2026-0007-1-K7Q2X9PL?s=sample",
      balance: "GHS 4,000.00",
      complete: false,
    },
  },
  maintenanceOffer: {
    template: "maintenanceOffer",
    view: {
      clientFirstName: "Kofi",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      freeDays: 30,
      freeEnds: "20 Dec 2026",
      freeEnded: false,
      plans: [
        {
          name: "Care",
          monthly: "GHS 400.00",
          yearly: "GHS 4,400.00",
          includes: [
            "Security and dependency updates",
            "Uptime monitoring",
            "Monthly backups check",
            "Up to 3 hours a month for changes, such as new sections, layout tweaks or fixes",
          ],
        },
        {
          name: "Care Plus",
          monthly: "GHS 900.00",
          yearly: null,
          includes: [
            "Everything in Care",
            "Up to 8 hours a month for changes and small new features",
            "Priority response within 1 working day",
            "Monthly performance report",
          ],
        },
      ],
      note: "Plans are optional. You can start or stop at any time. Unused hours don’t roll over.",
      whatsappLink: "https://wa.me/233241234567",
      planUrl: "https://oceaniccoder.dev/plan/q1?s=sample-signature-0000000000000000",
    },
  },
  ...planSamples(),
  accessCode: {
    template: "accessCode",
    view: { clientFirstName: "Kofi", quoteNumber: "Q-2026-0007", code: "482915", minutes: 10 },
  },
  accessLockedAlert: {
    template: "accessLockedAlert",
    view: {
      blocked: false,
      clientName: "Kofi Mensah",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      lockedOn: "20 Oct 2026",
      adminLink: "https://oceaniccoder.dev/admin/dashboard",
    },
  },
  invoiceAccessCode: {
    template: "accessCode",
    view: {
      kind: "invoice",
      clientFirstName: "Kofi",
      number: "INV-2026-0042",
      code: "482915",
      minutes: 10,
    },
  },
  receiptAccessCode: {
    template: "accessCode",
    view: {
      kind: "receipt",
      clientFirstName: "Kofi",
      number: "Q-2026-0007-1-K7Q2X9PL",
      code: "482915",
      minutes: 10,
    },
  },
  invoiceAccessLockedAlert: {
    template: "accessLockedAlert",
    view: {
      kind: "invoice",
      blocked: false,
      clientName: "Kofi Mensah",
      number: "INV-2026-0042",
      lockedOn: "20 Oct 2026",
      adminLink: "https://oceaniccoder.dev/admin/dashboard",
    },
  },
  invoiceAccessLinkBlockedAlert: {
    template: "accessLockedAlert",
    view: {
      kind: "invoice",
      blocked: false,
      linkBlocked: true,
      clientName: "Kofi Mensah",
      number: "INV-512345",
      lockedOn: "20 Oct 2026",
      adminLink: "https://oceaniccoder.dev/admin/dashboard",
    },
  },
  paymentAlert: {
    template: "paymentAlert",
    view: {
      kind: "paid",
      problem: "",
      clientName: "Kofi Mensah",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      stageLabel: "Deposit",
      amount: "GHS 6,000.00",
      method: "Mobile Money",
      reference: "Q-2026-0007-1-K7Q2X9PL",
      balance: "GHS 4,000.00",
      adminLink: "https://oceaniccoder.dev/admin/dashboard",
    },
  },
  paymentAlertProblem: {
    template: "paymentAlert",
    view: {
      kind: "problem",
      problem: "A second payment arrived for a stage that was already paid. Refund it in Paystack.",
      clientName: "Kofi Mensah",
      quoteNumber: "Q-2026-0007",
      title: "Online store with Paystack checkout",
      stageLabel: "Deposit",
      amount: "GHS 6,000.00",
      method: "Card",
      reference: "Q-2026-0007-1-ZZZZZZZZ",
      balance: "",
      adminLink: "https://oceaniccoder.dev/admin/dashboard",
    },
  },
};

const SAMPLES = Object.fromEntries(
  Object.entries(SAMPLE_VIEWS).map(([name, { template, view }]) => [name, () => T[template](view)]),
);

module.exports = { SAMPLES, SAMPLE_VIEWS };
