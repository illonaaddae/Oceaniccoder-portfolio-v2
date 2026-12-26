/* global HTMLParagraphElement */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LuCircleCheck } from "react-icons/lu";
import TurnstileSlot from "@/components/TurnstileSlot";
import { useTurnstile } from "@/hooks/useTurnstile";
import { postJson } from "@/services/api/dataApi";
import { sendErrorDetail } from "../sendError";
import { FieldError, Sheet } from "./Sheet";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const NO_TOKEN = "Please wait for the spam check to finish, then try again.";

/** Checks an email field; "" when it's fine. */
export function emailProblem(value: string): string {
  if (!value.trim()) return "Enter your email address.";
  return EMAIL.test(value.trim()) ? "" : "Enter an email address like name@example.com.";
}

/**
 * The newsletter sign-up behind the top bar's Subscribe. It posts to
 * /api/newsletter-signup, which runs Turnstile, the caps and the welcome
 * email. Turnstile mounts with this sheet, so the page loads no third-party
 * script until a visitor opens it.
 */
export function SubscribeSheet({
  opener,
  onClose,
}: {
  opener: HTMLElement | null;
  onClose: () => void;
}) {
  const turnstile = useTurnstile();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  // Not about the field (spam check, server): shown in the polite status.
  const [formError, setFormError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  // A ref, not state: two clicks in the same tick both see state as idle.
  const busy = useRef(false);
  const doneRef = useRef<HTMLParagraphElement>(null);
  const ids = { email: useId(), error: useId() };

  useEffect(() => {
    // The form (and the focused button) is gone: put focus on the result.
    if (done) doneRef.current?.focus();
  }, [done]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy.current) return;
    const problem = emailProblem(email);
    if (problem) {
      setError(problem);
      // As in MessageSheet: focus goes to the field, which reads its error.
      document.getElementById(ids.email)?.focus();
      return;
    }
    // TurnstileSlot already shows why the spam check failed.
    if (turnstile.error) return;
    if (!turnstile.token) {
      setFormError(NO_TOKEN);
      return;
    }
    busy.current = true;
    setSending(true);
    setError("");
    setFormError("");
    try {
      await postJson("/api/newsletter-signup", {
        email: email.trim(),
        turnstileToken: turnstile.token,
      });
      setDone(true);
    } catch (err) {
      turnstile.reset();
      setFormError(sendErrorDetail(err) || "You weren't signed up. Please try again.");
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  return (
    <Sheet
      title="Get my new posts by email"
      line="One email when I publish. Unsubscribe from any email."
      hideLead={done}
      opener={opener}
      closeLabel="Close"
      onClose={onClose}
    >
      <div role="status" aria-live="polite" className="lk-done-wrap">
        {done && (
          <p ref={doneRef} className="lk-done" tabIndex={-1}>
            <LuCircleCheck className="lk-done-icon" aria-hidden="true" focusable="false" />
            <b>You're in.</b> <span>Check your inbox for a welcome email.</span>
          </p>
        )}
        {sending && <span className="sr-only">Signing you up…</span>}
      </div>
      {!done && (
        <form className="lk-form" onSubmit={submit} noValidate>
          <div className="lk-field">
            <label htmlFor={ids.email} className="lk-label">
              Your email
            </label>
            <input
              id={ids.email}
              className="lk-input lk-input-pill"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
                if (formError) setFormError("");
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={ids.error}
            />
            <FieldError id={ids.error} message={error} />
          </div>
          <TurnstileSlot turnstile={turnstile} />
          <div className="lk-form-status" aria-live="polite">
            {formError && <p className="lk-field-error">{formError}</p>}
          </div>
          <button
            type="submit"
            className="rd-btn rd-btn-primary lk-send"
            aria-disabled={sending || undefined}
          >
            Subscribe
          </button>
        </form>
      )}
    </Sheet>
  );
}
