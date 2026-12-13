import React, { useEffect, useId, useState } from "react";
import { LuMailPlus, LuSend } from "react-icons/lu";
import {
  sendTestimonialRequest,
  type TestimonialRequest,
} from "@/services/api/testimonialRequests";
import { DetailDrawer } from "../../shell/DetailDrawer";
import { useDash } from "../../shell/DashContext";
import { DISCARD, useConfirmOrNative } from "../../ConfirmContext";
import { AutoTextarea } from "../shared/AutoTextarea";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY = { name: "", email: "", note: "" };
type Field = "name" | "email";

type Props = {
  open: boolean;
  theme: "light" | "dark";
  onClose: () => void;
  onSent: (r: TestimonialRequest) => void;
};

/** Asks someone for a testimonial: their name, email and an optional note. */
export function RequestDrawer({ open, theme, onClose, onSent }: Props) {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const id = useId();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    setErrors({});
    setProblem("");
  }, [open]);

  const dirty = !!(form.name.trim() || form.email.trim() || form.note.trim());
  const close = async () => {
    if (sending) return;
    if (dirty && !(await confirm(DISCARD))) return;
    onClose();
  };

  const check = (f = form) => ({
    name: f.name.trim() ? undefined : "Add their name.",
    email: EMAIL.test(f.email.trim()) ? undefined : "Add an email address like name@example.com.",
  });

  const set = (field: keyof typeof EMPTY) => (value: string) => {
    const next = { ...form, [field]: value };
    setForm(next);
    if (problem) setProblem("");
    if (field !== "note" && errors[field])
      setErrors((e) => ({ ...e, [field]: check(next)[field] }));
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const found = check();
    setErrors(found);
    const first = (["name", "email"] as Field[]).find((f) => found[f]);
    if (first) {
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    setSending(true);
    setProblem("");
    try {
      const request = await sendTestimonialRequest({
        name: form.name.trim(),
        email: form.email.trim(),
        ...(form.note.trim() && { note: form.note.trim() }),
      });
      toast.success(`Asked ${request.name} for a testimonial.`);
      onSent(request);
      onClose();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't send the request. Try again.");
    } finally {
      setSending(false);
    }
  };

  const described = (f: Field, hint?: string) =>
    [hint, errors[f] ? `${id}-${f}-err` : ""].filter(Boolean).join(" ") || undefined;
  const err = (f: Field) =>
    errors[f] ? (
      <p id={`${id}-${f}-err`} className="lp-field-error">
        {errors[f]}
      </p>
    ) : null;

  return (
    <DetailDrawer
      open={open}
      onClose={() => void close()}
      theme={theme}
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuMailPlus />
        </span>
      }
      title="Request a testimonial"
      subtitle="Email someone the Kind words form"
      footer={
        <button
          type="submit"
          form={id}
          className="rd-btn rd-btn-primary cw-btn"
          aria-disabled={sending || undefined}
        >
          <LuSend aria-hidden="true" /> {sending ? "Sending…" : "Send request"}
        </button>
      }
    >
      <form id={id} className="lp-dform" onSubmit={(e) => void send(e)} noValidate>
        <section className="lp-dsec" aria-labelledby={`${id}-who`}>
          <h3 id={`${id}-who`} className="lp-dsec-title">
            Who to ask
          </h3>
          <div className="lp-form-field">
            <label htmlFor={`${id}-name`} className="lp-label">
              Name
            </label>
            <input
              id={`${id}-name`}
              className="dash-field"
              value={form.name}
              onChange={(e) => set("name")(e.target.value)}
              readOnly={sending}
              maxLength={100}
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={described("name")}
            />
            {err("name")}
          </div>
          <div className="lp-form-field">
            <label htmlFor={`${id}-email`} className="lp-label">
              Email
            </label>
            <input
              id={`${id}-email`}
              type="email"
              inputMode="email"
              className="dash-field"
              value={form.email}
              onChange={(e) => set("email")(e.target.value)}
              readOnly={sending}
              maxLength={254}
              autoComplete="off"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={described("email")}
            />
            {err("email")}
          </div>
          <div className="lp-form-field lp-span">
            <label htmlFor={`${id}-note`} className="lp-label">
              A note from you <span className="lp-optional">(optional)</span>
            </label>
            <AutoTextarea
              id={`${id}-note`}
              className="dash-field lp-prose"
              rows={3}
              maxLength={1000}
              value={form.note}
              onChange={(e) => set("note")(e.target.value)}
              readOnly={sending}
              aria-describedby={`${id}-hint`}
              placeholder="It was great working with you on…"
            />
            <p id={`${id}-hint`} className="lp-hint">
              They get an email from you with a link to the Kind words form, their name filled in.
              What they send waits here for your approval.
            </p>
          </div>
          {problem && (
            <p className="lp-field-error lp-span" role="alert">
              {problem}
            </p>
          )}
        </section>
      </form>
    </DetailDrawer>
  );
}
