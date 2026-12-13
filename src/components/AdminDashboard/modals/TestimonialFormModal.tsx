import React, { useId, useState } from "react";
import { LuCheck, LuQuote, LuSave, LuStar, LuTrash2 } from "react-icons/lu";
import { ImageUpload } from "../ImageUpload";
import { DetailDrawer } from "../shell/DetailDrawer";
import { useDash } from "../shell/DashContext";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { AutoTextarea } from "../tabs/shared/AutoTextarea";
import type { TestimonialFormModalProps } from "./TestimonialForm/types";
import { useTestimonialForm } from "./TestimonialForm/useTestimonialForm";

/** A testimonial in a side drawer: who, what they said, and how it shows on the site. */
export const TestimonialFormModal: React.FC<TestimonialFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingTestimonial: t,
  onApprove,
  onDelete,
}) => {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const idp = useId();
  const formId = `${idp}-form`;
  const [acting, setActing] = useState(false);
  const { form, setForm, loading, handleSubmit, isDirty } = useTestimonialForm({
    isOpen,
    onClose,
    onSubmit,
    editingTestimonial: t,
  });
  const pending = t?.approved === false;
  const busy = loading || acting;
  const who = t?.name || "this person";

  const close = async () => {
    if (busy) return;
    if (isDirty() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const approve = async () => {
    if (!t || !onApprove || busy) return;
    setActing(true);
    try {
      await onApprove(t.$id);
      toast.success(`Approved ${who}'s testimonial. It shows on the site now.`);
      onClose();
    } catch {
      toast.error("Couldn't approve it. Try again.");
    } finally {
      setActing(false);
    }
  };

  const remove = async () => {
    if (!t || !onDelete || busy) return;
    const ok = await confirm({
      message: `Delete ${who}'s testimonial?`,
      description: "This will permanently remove the testimonial.",
      confirmLabel: "Delete testimonial",
    });
    if (!ok) return;
    setActing(true);
    try {
      await onDelete(t.$id);
      toast.success(`Deleted ${who}'s testimonial.`);
      onClose();
    } catch {
      toast.error("Couldn't delete it. Try again.");
    } finally {
      setActing(false);
    }
  };

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      size="wide"
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuQuote />
        </span>
      }
      title={t ? "Edit testimonial" : "New testimonial"}
      subtitle={
        t
          ? pending
            ? `${t.name}, waiting for your approval`
            : t.name
          : "Add kind words someone sent you"
      }
      footer={
        <>
          {pending && onApprove && (
            <button
              type="button"
              className="rd-btn rd-btn-primary cw-btn"
              aria-disabled={busy || undefined}
              onClick={() => void approve()}
            >
              <LuCheck aria-hidden="true" /> Approve and publish
            </button>
          )}
          <button
            type="submit"
            form={formId}
            className={`rd-btn ${pending && onApprove ? "rd-btn-secondary" : "rd-btn-primary"} cw-btn`}
            aria-disabled={busy || undefined}
          >
            <LuSave aria-hidden="true" />{" "}
            {loading ? "Saving…" : t ? "Save changes" : "Add testimonial"}
          </button>
          {t && onDelete && (
            <button
              type="button"
              className="cw-delete lp-end"
              aria-disabled={busy || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> Delete testimonial
            </button>
          )}
        </>
      }
    >
      <form id={formId} className="lp-dform" onSubmit={(e) => void handleSubmit(e)}>
        <section className="lp-dsec" aria-labelledby={`${idp}-who`}>
          <h3 id={`${idp}-who`} className="lp-dsec-title">
            Who said it
          </h3>
          <div className="lp-form-field">
            <label htmlFor={`${idp}-name`} className="lp-label">
              Name
            </label>
            <input
              id={`${idp}-name`}
              className="dash-field"
              required
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="lp-form-field">
            <label htmlFor={`${idp}-role`} className="lp-label">
              Role
            </label>
            <input
              id={`${idp}-role`}
              className="dash-field"
              required
              value={form.role}
              onChange={(e) => set("role", e.target.value)}
              placeholder="Senior developer, founder, mentee…"
              autoComplete="off"
            />
          </div>
          <div className="lp-form-field">
            <label htmlFor={`${idp}-company`} className="lp-label">
              Company <span className="lp-optional">(optional)</span>
            </label>
            <input
              id={`${idp}-company`}
              className="dash-field"
              value={form.company}
              onChange={(e) => set("company", e.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="lp-form-field lp-span">
            <ImageUpload
              value={form.image}
              onChange={(url) => set("image", url)}
              label="Photo (optional)"
              theme={theme}
            />
          </div>
        </section>

        <section className="lp-dsec" aria-labelledby={`${idp}-said`}>
          <h3 id={`${idp}-said`} className="lp-dsec-title">
            What they said
          </h3>
          <div className="lp-form-field lp-span">
            <label htmlFor={`${idp}-content`} className="lp-label">
              Testimonial
            </label>
            <AutoTextarea
              id={`${idp}-content`}
              required
              rows={5}
              value={form.content}
              onChange={(e) => set("content", e.target.value)}
              className="dash-field lp-prose"
            />
          </div>
        </section>

        <section className="lp-dsec" aria-labelledby={`${idp}-site`}>
          <h3 id={`${idp}-site`} className="lp-dsec-title">
            On the site
          </h3>
          <fieldset className="lp-form-field ts-rating">
            <legend className="lp-label">Rating</legend>
            <div className="ts-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="ts-star" data-on={n <= form.rating || undefined}>
                  <input
                    type="radio"
                    name={`${idp}-rating`}
                    value={n}
                    checked={form.rating === n}
                    onChange={() => set("rating", n)}
                    className="sr-only"
                  />
                  <LuStar aria-hidden="true" />
                  <span className="sr-only">
                    {n} {n === 1 ? "star" : "stars"}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="lp-form-field">
            <label htmlFor={`${idp}-order`} className="lp-label">
              Order
            </label>
            <input
              id={`${idp}-order`}
              type="number"
              min={0}
              inputMode="numeric"
              className="dash-field ts-order"
              value={form.order}
              onChange={(e) => set("order", Math.max(0, parseInt(e.target.value, 10) || 0))}
              aria-describedby={`${idp}-order-hint`}
            />
            <p id={`${idp}-order-hint`} className="lp-hint">
              Lower numbers show first.
            </p>
          </div>
          <div className="lp-form-field lp-span">
            <button
              type="button"
              className="dash-pill lp-star"
              aria-pressed={form.featured}
              onClick={() => set("featured", !form.featured)}
            >
              <LuStar aria-hidden="true" /> Featured testimonial
            </button>
          </div>
        </section>
      </form>
    </DetailDrawer>
  );
};
