import type { LegalSection, LegalUi } from "../legal/legalUi";

/**
 * Terms for paid maintenance plans. Every statement here is a rule the owner
 * set (docs/superpowers/specs/2026-12-05-maintenance-billing-design.md) or one
 * the billing code enforces; change the code and this text together, and
 * update LAST_UPDATED. Rendered by the live page and the redesign.
 */

export const MAINTENANCE_LAST_UPDATED = "5 December 2026";
export const MAINTENANCE_LAST_UPDATED_ISO = "2026-12-05";
export const MAINTENANCE_TITLE = "Maintenance plan terms";
export const MAINTENANCE_DESCRIPTION =
  "How OceanicCoder maintenance plans are billed: monthly or yearly, by card or invoice, what happens if a payment is missed, and how to cancel.";
export const MAINTENANCE_LEAD =
  "These terms apply when you choose a maintenance plan for a project Illona Addae (OceanicCoder) built for you. They explain how you pay, what happens if a payment is missed, and how to cancel.";

const S = {
  what: { id: "what", title: "What a plan is" },
  starts: { id: "starts", title: "When billing starts" },
  card: { id: "card", title: "Paying by card" },
  invoice: { id: "invoice", title: "Paying by invoice" },
  missed: { id: "missed", title: "If a payment is missed" },
  cancel: { id: "cancel", title: "Cancelling" },
  price: { id: "price", title: "Price" },
  questions: { id: "questions", title: "Questions" },
} satisfies Record<string, LegalSection>;

export const MAINTENANCE_SECTIONS: LegalSection[] = Object.values(S);

export function MaintenanceTermsBody({ ui }: { ui: LegalUi }) {
  const { Section, List, EmailLink, Updated } = ui;
  return (
    <>
      <Section {...S.what}>
        <p>
          A plan is the support listed on your quote, such as updates, monitoring and hours for
          changes, for a monthly price. Some plans can also be paid yearly, for less than twelve
          months would cost.
        </p>
      </Section>

      <Section {...S.starts}>
        <p>
          Billing starts on the day your free support period ends. If you choose a plan after that
          day, it starts on the day you choose it. You are never billed for days that are already
          covered by your free support.
        </p>
      </Section>

      <Section {...S.card}>
        <p>
          If you pay by card, you are charged automatically each month or year until you cancel. You
          agree to this with a box you tick yourself before your card is saved, and the amount and
          how often you are charged are shown next to it. Your card is handled by Paystack; we never
          see or keep your full card number. Each charge is followed by a receipt by email.
        </p>
      </Section>

      <Section {...S.invoice}>
        <p>
          If you choose to pay by invoice, an invoice is emailed to you 3 days before each due date.
          You can pay it with mobile money, a card (charged once, not saved) or a bank transfer.
        </p>
      </Section>

      <Section {...S.missed}>
        <p>If a card payment is declined, or an invoice is still unpaid on its due date:</p>
        <List>
          <li>we email you a link to pay, by card, mobile money or bank transfer;</li>
          <li>we send reminders after 3 and 6 days;</li>
          <li>if it is still unpaid, the plan stops on day 7.</li>
        </List>
        <p>You can start a plan again at any time from the same link.</p>
      </Section>

      <Section {...S.cancel}>
        <p>
          You can cancel at any time from your plan page, which is linked from every receipt and
          invoice email. Your plan keeps running to the end of the period you have paid for, and you
          are not charged again.
        </p>
        <p>
          The period you have already paid for, including the rest of a yearly plan, is not
          refunded.
        </p>
      </Section>

      <Section {...S.price}>
        <p>
          The price of your plan is fixed when it starts. If plan prices change later, your plan
          keeps the price you started on.
        </p>
      </Section>

      <Section {...S.questions}>
        <p>
          For anything about your plan, email <EmailLink />.
        </p>
        <Updated>Last updated: {MAINTENANCE_LAST_UPDATED}</Updated>
      </Section>
    </>
  );
}
