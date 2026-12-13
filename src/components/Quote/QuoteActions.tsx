import { useEffect, useRef, useState, type ComponentRef } from "react";
import { LuCircleAlert } from "react-icons/lu";
import { isLockedError, respondToQuote } from "@/services/api/quotes";
import { formatDate } from "@/utils/quoteMath";
import type { ClientQuote } from "@/types/quote";

function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" className="hl-field-error">
      <LuCircleAlert aria-hidden="true" />
      {message}
    </p>
  );
}

export default function QuoteActions({
  token,
  quote,
  onChange,
  onLocked,
}: {
  token: string;
  quote: ClientQuote;
  onChange: (q: ClientQuote) => void;
  /** The unlock ended while the page was open: show the code screen. */
  onLocked?: () => void;
}) {
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The two forms swap in place, so move focus with them.
  const reasonRef = useRef<ComponentRef<"textarea">>(null);
  const declineRef = useRef<ComponentRef<"button">>(null);
  const swapped = useRef(false);
  useEffect(() => {
    if (!swapped.current) return;
    (declining ? reasonRef : declineRef).current?.focus();
  }, [declining]);
  const swap = (next: boolean) => {
    swapped.current = true;
    setError(null);
    setDeclining(next);
  };

  const submit = async (body: Parameters<typeof respondToQuote>[1]) => {
    setBusy(true);
    setError(null);
    try {
      const { quote: updated } = await respondToQuote(token, body);
      onChange(updated);
    } catch (err) {
      if (onLocked && isLockedError(err)) {
        onLocked();
        return;
      }
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const whatsapp = quote.contact.whatsapp
    ? `https://wa.me/${quote.contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi, I have a question about quote ${quote.quoteNumber}.`)}`
    : null;

  return (
    <section className="qt-decide" id="decision" aria-labelledby="decision-title">
      <h2 id="decision-title" className="qt-decide-title">
        Your decision
      </h2>
      {!declining ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit({ action: "accept", name: name.trim(), agree });
          }}
        >
          <div className="hl-field">
            <label htmlFor="accept-name" className="hl-label">
              Type your full name to accept
            </label>
            <input
              id="accept-name"
              className="hl-input bf-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              placeholder={quote.clientName}
            />
          </div>
          <label className="bf-consent qt-agree" htmlFor="accept-agree">
            <input
              id="accept-agree"
              type="checkbox"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
            />
            <span>I agree to the scope, payment plan and terms in this quote.</span>
          </label>
          {/* The signature line fills in as they type. */}
          <p className="qt-sign" aria-hidden="true">
            <span className="qt-sign-name">{name.trim() || " "}</span>
            <span className="qt-sign-line mono">
              Signed · {formatDate(new Date().toISOString())}
            </span>
          </p>
          {error && <ErrorLine message={error} />}
          <button
            type="submit"
            className="rd-btn rd-btn-primary qt-accept"
            disabled={busy || name.trim().length < 3 || !agree}
            aria-busy={busy || undefined}
          >
            {busy ? "Accepting…" : "Accept quote"}
          </button>
          <div className="qt-not-yet">
            <span className="muted">Not ready yet?</span>
            <a
              className="link"
              href={`mailto:${quote.contact.email}?subject=${encodeURIComponent(`Question about ${quote.quoteNumber}`)}`}
            >
              Ask a question
            </a>
            {whatsapp && (
              <a className="link" href={whatsapp} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            )}
            <button
              ref={declineRef}
              type="button"
              className="link qt-decline"
              onClick={() => swap(true)}
            >
              Decline
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit({ action: "decline", reason: reason.trim() });
          }}
        >
          <div className="hl-field">
            <label htmlFor="decline-reason" className="hl-label">
              Anything we should know? (optional)
            </label>
            <textarea
              id="decline-reason"
              ref={reasonRef}
              className="hl-input bf-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
            />
          </div>
          {error && <ErrorLine message={error} />}
          <div className="pay-done-actions qt-decline-go">
            <button
              type="submit"
              className="rd-btn rd-btn-secondary"
              disabled={busy}
              aria-busy={busy || undefined}
            >
              {busy ? "Sending…" : "Decline quote"}
            </button>
            <button type="button" className="link pay-restart" onClick={() => swap(false)}>
              Back
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
