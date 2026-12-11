import { LuCheck } from "react-icons/lu";
import { journeySteps } from "./journey";
import type { ClientQuote } from "@/types/quote";

// Phones get the steps stacked as a short list; from 640px up they run in a
// row joined by rules (quote.css .qt-steps).
export default function JourneyBar({ quote }: { quote: ClientQuote }) {
  if (quote.status === "declined" || quote.status === "expired") return null;
  const steps = journeySteps(quote);
  return (
    <nav aria-label="Progress" className="qt-steps">
      <ol>
        {steps.map((s, i) => (
          <li
            key={s.key}
            data-done={s.done || undefined}
            aria-current={s.current ? "step" : undefined}
          >
            <span className="qt-step-dot mono" aria-hidden="true">
              {s.done ? <LuCheck /> : i + 1}
            </span>
            {s.label}
            {s.done && <span className="sr-only"> (completed)</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
