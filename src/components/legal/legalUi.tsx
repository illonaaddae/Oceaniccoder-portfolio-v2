import type { ComponentType, ReactNode } from "react";

/**
 * The building blocks a legal page's wording is rendered with. The wording
 * lives once (privacyContent, maintenanceTermsContent); the live site and the
 * redesign each pass their own look, so the two can never say different things.
 */
export type LegalSection = { id: string; title: string };

type Children = { children: ReactNode };

export type LegalUi = {
  Section: ComponentType<LegalSection & Children>;
  SubHeading: ComponentType<Children>;
  List: ComponentType<Children>;
  Strong: ComponentType<Children>;
  EmailLink: ComponentType;
  /** The "Last updated" line at the end of the text. */
  Updated: ComponentType<Children>;
};

export const CONTACT_EMAIL = "hello@oceaniccoder.dev";

const linkClass =
  "underline underline-offset-2 text-[var(--accent-teal)] hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-teal)] rounded-sm";

/** The live site's look (Tailwind), unchanged from the original pages. */
export const liveLegalUi: LegalUi = {
  Section: ({ id, title, children }) => (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-2xl font-semibold text-[var(--text-primary)]">
        {title}
      </h2>
      {children}
    </section>
  ),
  SubHeading: ({ children }) => (
    <h3 className="text-lg font-semibold text-[var(--text-primary)] pt-2">{children}</h3>
  ),
  List: ({ children }) => <ul className="list-disc pl-6 space-y-2">{children}</ul>,
  Strong: ({ children }) => <strong className="text-[var(--text-primary)]">{children}</strong>,
  EmailLink: () => (
    <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
      {CONTACT_EMAIL}
    </a>
  ),
  Updated: ({ children }) => <p className="text-[var(--text-primary)] font-medium">{children}</p>,
};
