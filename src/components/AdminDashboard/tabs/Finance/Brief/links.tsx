// Links and disclosure summaries shared by the brief and its drawers.

import { LuExternalLink } from "react-icons/lu";
import { focusRing, strong, useTheme } from "../ui";

/**
 * A link that opens in a new tab, saying so to screen readers. `more` is
 * read after the visible text, so the name starts with what is shown (for
 * voice control) and still says which page it is.
 */
export function OutLink({
  href,
  more = "",
  accent = false,
  children,
}: {
  href: string;
  more?: string;
  /** In the accent colour with an arrow out, for an option's Source and Provider. */
  accent?: boolean;
  children: string;
}) {
  const theme = useTheme();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-11 items-center gap-1.5 rounded underline underline-offset-2 ${focusRing(theme)}`}
      style={accent ? { color: "var(--accent)" } : strong}
    >
      {children}
      {accent && <LuExternalLink aria-hidden="true" />}{" "}
      <span className="sr-only">{`${more}(opens in a new tab)`}</span>
    </a>
  );
}

/** A disclosure's summary: keeps its marker, 44px tall, with the card's focus ring. */
export function Summary({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <summary
      className={`cursor-pointer rounded py-3 text-sm font-semibold ${focusRing(theme)}`}
      style={strong}
    >
      {children}
    </summary>
  );
}
