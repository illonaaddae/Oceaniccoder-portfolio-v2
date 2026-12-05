import React from "react";
import { Helmet } from "react-helmet-async";

/**
 * Terms for paid maintenance plans, at /maintenance-terms. Every statement
 * here is a rule the owner set (docs/superpowers/specs/2026-12-05-maintenance-billing-design.md)
 * or one the billing code enforces; change the code and this page together,
 * and update LAST_UPDATED.
 */

const CONTACT_EMAIL = "hello@oceaniccoder.dev";
const LAST_UPDATED = "5 December 2026";
const TITLE = "Maintenance plan terms · OceanicCoder";
const DESCRIPTION =
  "How OceanicCoder maintenance plans are billed: monthly or yearly, by card or invoice, what happens if a payment is missed, and how to cancel.";

const linkClass =
  "underline underline-offset-2 text-[var(--accent-teal)] hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-teal)] rounded-sm";

const EmailLink = () => (
  <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
    {CONTACT_EMAIL}
  </a>
);

const Section = ({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) => (
  <section aria-labelledby={id} className="space-y-4">
    <h2 id={id} className="text-2xl font-semibold text-[var(--text-primary)]">
      {title}
    </h2>
    {children}
  </section>
);

const List = ({ children }: { children: React.ReactNode }) => (
  <ul className="list-disc pl-6 space-y-2">{children}</ul>
);

const MaintenanceTermsPage: React.FC = () => (
  <div
    className="min-h-dvh pt-28 pb-20"
    style={{
      background:
        "linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-primary) 50%, var(--bg-tertiary) 100%)",
    }}
  >
    <Helmet>
      <title>{TITLE}</title>
      <meta name="description" content={DESCRIPTION} />
      <meta property="og:title" content={TITLE} />
      <meta property="og:description" content={DESCRIPTION} />
      <meta property="og:url" content="https://oceaniccoder.dev/maintenance-terms" />
    </Helmet>

    <article className="container mx-auto px-6 max-w-3xl space-y-10 text-base leading-relaxed text-[var(--text-secondary)]">
      <header className="space-y-4">
        <h1 className="text-4xl md:text-5xl font-bold text-[var(--text-primary)]">
          Maintenance plan terms
        </h1>
        <p className="text-lg">
          These terms apply when you choose a maintenance plan for a project Illona Addae
          (OceanicCoder) built for you. They explain how you pay, what happens if a payment is
          missed, and how to cancel.
        </p>
      </header>

      <Section id="what" title="What a plan is">
        <p>
          A plan is the support listed on your quote, such as updates, monitoring and hours for
          changes, for a monthly price. Some plans can also be paid yearly, for less than twelve
          months would cost.
        </p>
      </Section>

      <Section id="starts" title="When billing starts">
        <p>
          Billing starts on the day your free support period ends. If you choose a plan after that
          day, it starts on the day you choose it. You are never billed for days that are already
          covered by your free support.
        </p>
      </Section>

      <Section id="card" title="Paying by card">
        <p>
          If you pay by card, you are charged automatically each month or year until you cancel. You
          agree to this with a box you tick yourself before your card is saved, and the amount and
          how often you are charged are shown next to it. Your card is handled by Paystack; we never
          see or keep your full card number. Each charge is followed by a receipt by email.
        </p>
      </Section>

      <Section id="invoice" title="Paying by invoice">
        <p>
          If you choose to pay by invoice, an invoice is emailed to you 3 days before each due date.
          You can pay it with mobile money, a card (charged once, not saved) or a bank transfer.
        </p>
      </Section>

      <Section id="missed" title="If a payment is missed">
        <p>If a card payment is declined, or an invoice is still unpaid on its due date:</p>
        <List>
          <li>we email you a link to pay, by card, mobile money or bank transfer;</li>
          <li>we send reminders after 3 and 6 days;</li>
          <li>if it is still unpaid, the plan stops on day 7.</li>
        </List>
        <p>You can start a plan again at any time from the same link.</p>
      </Section>

      <Section id="cancel" title="Cancelling">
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

      <Section id="price" title="Price">
        <p>
          The price of your plan is fixed when it starts. If plan prices change later, your plan
          keeps the price you started on.
        </p>
      </Section>

      <Section id="questions" title="Questions">
        <p>
          For anything about your plan, email <EmailLink />.
        </p>
        <p className="text-[var(--text-primary)] font-medium">Last updated: {LAST_UPDATED}</p>
      </Section>
    </article>
  </div>
);

export default MaintenanceTermsPage;
