import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import TurnstileSlot from "@/components/TurnstileSlot";
import { useTurnstile } from "@/hooks/useTurnstile";
import { createMessage } from "@/services/api/messages";
import { PERSON } from "../data";
import { sendErrorDetail } from "../sendError";
import { FieldError, Sheet } from "./Sheet";
import { NO_TOKEN, emailProblem } from "./SubscribeSheet";

/** The subject every message from this page carries in her Messages tab. */
const SUBJECT = "From my links page";

type Fields = { name: string; email: string; message: string };
const EMPTY: Fields = { name: "", email: "", message: "" };

function problems(f: Fields): Partial<Fields> {
  const out: Partial<Fields> = {};
  if (!f.name.trim()) out.name = "Enter your name.";
  const email = emailProblem(f.email);
  if (email) out.email = email;
  if (!f.message.trim()) out.message = "Write a message.";
  return out;
}

/**
 * Send me a message: posts to /api/submit/messages (the server's field rules,
 * Turnstile and rate limits apply). On success the page closes the sheet and
 * shows its toast; on failure the sheet stays open with what was typed.
 */
export function MessageSheet({
  opener,
  onClose,
  onSent,
}: {
  opener: HTMLElement | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const turnstile = useTurnstile();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [errors, setErrors] = useState<Partial<Fields>>({});
  const [formError, setFormError] = useState("");
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const ids = {
    name: useId(),
    nameError: useId(),
    email: useId(),
    emailError: useId(),
    message: useId(),
    messageError: useId(),
  };

  const set = (key: keyof Fields) => (value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
    if (formError) setFormError("");
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy.current) return;
    const found = problems(fields);
    if (Object.keys(found).length) {
      setErrors(found);
      const first = (["name", "email", "message"] as const).find((k) => found[k]) ?? "name";
      document.getElementById(ids[first])?.focus();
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
    setFormError("");
    try {
      await createMessage(
        {
          name: fields.name.trim(),
          email: fields.email.trim(),
          subject: SUBJECT,
          message: fields.message.trim(),
        },
        turnstile.token,
      );
      onSent();
    } catch (err) {
      turnstile.reset();
      setFormError(
        sendErrorDetail(err) ||
          `Your message wasn't sent. Please try again, or email ${PERSON.email}.`,
      );
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const field = (
    key: keyof Fields,
    label: string,
    errorId: string,
    control: (props: {
      id: string;
      value: string;
      "aria-invalid"?: true;
      "aria-describedby": string;
    }) => ReactNode,
  ) => (
    <div className="lk-field">
      <label htmlFor={ids[key]} className="lk-label">
        {label}
      </label>
      {control({
        id: ids[key],
        value: fields[key],
        "aria-invalid": errors[key] ? true : undefined,
        "aria-describedby": errorId,
      })}
      <FieldError id={errorId} message={errors[key] ?? ""} />
    </div>
  );

  return (
    <Sheet
      title="Send me a message"
      line="I'll reply by email."
      opener={opener}
      closeLabel="Cancel"
      onClose={onClose}
    >
      <form className="lk-form" onSubmit={submit} noValidate>
        {field("name", "Your name", ids.nameError, (p) => (
          <input
            {...p}
            className="lk-input"
            autoComplete="name"
            maxLength={100}
            onChange={(e) => set("name")(e.target.value)}
          />
        ))}
        {field("email", "Your email", ids.emailError, (p) => (
          <input
            {...p}
            className="lk-input"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            onChange={(e) => set("email")(e.target.value)}
          />
        ))}
        {field("message", "Message", ids.messageError, (p) => (
          <textarea
            {...p}
            className="lk-input lk-textarea"
            rows={4}
            maxLength={5000}
            onChange={(e) => set("message")(e.target.value)}
          />
        ))}
        <TurnstileSlot turnstile={turnstile} />
        <div className="lk-form-status" aria-live="polite">
          {sending && <span className="sr-only">Sending your message…</span>}
          {formError && <p className="lk-field-error">{formError}</p>}
        </div>
        <button
          type="submit"
          className="rd-btn rd-btn-primary lk-send"
          aria-disabled={sending || undefined}
        >
          Send
        </button>
      </form>
    </Sheet>
  );
}
