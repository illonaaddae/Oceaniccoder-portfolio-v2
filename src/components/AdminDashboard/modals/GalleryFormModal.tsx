import React, { useId, useState } from "react";
import { LuEye, LuImage, LuSave, LuTrash2 } from "react-icons/lu";
import { DISCARD, useConfirmOrNative } from "../ConfirmContext";
import { useDash } from "../shell/DashContext";
import { DetailDrawer } from "../shell/DetailDrawer";
import { ImageUpload } from "../ImageUpload";
import { useGalleryForm } from "./GalleryForm/useGalleryForm";
import type { GalleryFormModalProps } from "./GalleryForm/types";

/** A gallery image, added or edited in the side drawer. */
export const GalleryFormModal: React.FC<GalleryFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  theme,
  editingImage,
  totalImages = 0,
  onDelete,
}) => {
  const g = useGalleryForm(isOpen, editingImage, totalImages, onSubmit);
  const confirm = useConfirmOrNative();
  const { toast } = useDash();
  const idp = useId();
  const formId = `${idp}-form`;
  const [deleting, setDeleting] = useState(false);
  const [missingImage, setMissingImage] = useState(false);

  const close = async () => {
    if (g.isDirty() && !(await confirm(DISCARD))) return;
    setMissingImage(false);
    onClose();
  };

  const remove = async () => {
    if (!editingImage || !onDelete || deleting) return;
    const name = editingImage.alt?.trim() || "this image";
    const ok = await confirm({
      message: `Delete "${name}"?`,
      description: "It comes off the site's gallery. This can't be undone.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete(editingImage.$id);
      toast.success(`Deleted "${name}".`);
      onClose();
      // Its card is gone, so focus returns to the grid rather than the page top.
      requestAnimationFrame(() =>
        (document.getElementById("gl-grid") ?? document.getElementById("dash-main"))?.focus(),
      );
    } catch {
      toast.error("Couldn't delete the image. Try again.");
    } finally {
      setDeleting(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    if (!g.form.src) {
      e.preventDefault();
      setMissingImage(true);
      document.getElementById(`${idp}-image`)?.querySelector<HTMLElement>("button, input")?.focus();
      return;
    }
    setMissingImage(false);
    void g.handleSubmit(e);
  };

  const title = editingImage ? "Edit image" : "New image";

  return (
    <DetailDrawer
      open={isOpen}
      onClose={() => void close()}
      theme={theme}
      lead={
        <span className="ov-chip" aria-hidden="true">
          <LuImage />
        </span>
      }
      title={title}
      subtitle={editingImage?.alt || undefined}
      footer={
        <>
          <button
            type="submit"
            form={formId}
            className="rd-btn rd-btn-primary cw-btn"
            aria-disabled={g.loading || undefined}
            aria-busy={g.loading || undefined}
            onClick={(e) => {
              if (g.loading) e.preventDefault();
            }}
          >
            <LuSave aria-hidden="true" />
            {g.loading ? "Saving…" : editingImage ? "Save changes" : "Add image"}
          </button>
          {editingImage && onDelete && (
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn cw-delete lp-end"
              aria-disabled={deleting || undefined}
              onClick={() => void remove()}
            >
              <LuTrash2 aria-hidden="true" /> {deleting ? "Deleting…" : "Delete image"}
            </button>
          )}
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="lp-dform" aria-label={title}>
        <section className="lp-dsec" aria-label="Image">
          <div id={`${idp}-image`} className="lp-form-field lp-span">
            <ImageUpload
              value={g.form.src}
              onChange={(url) => {
                g.set("src", url);
                if (url) setMissingImage(false);
              }}
              label="Image"
              theme={theme}
            />
            {missingImage && (
              <p className="lp-field-error" role="alert">
                Add an image.
              </p>
            )}
          </div>
          <div className="lp-form-field lp-span">
            <label htmlFor={`${idp}-alt`} className="lp-label">
              Alt text
            </label>
            <input
              id={`${idp}-alt`}
              type="text"
              required
              value={g.form.alt}
              onChange={(e) => g.set("alt", e.target.value)}
              className="dash-field"
              placeholder="What the photo shows"
            />
          </div>
          <div className="lp-form-field lp-span">
            <label htmlFor={`${idp}-caption`} className="lp-label">
              Caption
            </label>
            <input
              id={`${idp}-caption`}
              type="text"
              value={g.form.caption}
              onChange={(e) => g.set("caption", e.target.value)}
              className="dash-field"
            />
          </div>
          <div className="lp-form-field">
            <label htmlFor={`${idp}-order`} className="lp-label">
              Order
            </label>
            <input
              id={`${idp}-order`}
              type="number"
              min={0}
              inputMode="numeric"
              value={g.form.order}
              onChange={(e) => g.set("order", Math.max(0, parseInt(e.target.value, 10) || 0))}
              className="dash-field"
              aria-describedby={`${idp}-order-hint`}
            />
            <p id={`${idp}-order-hint`} className="lp-hint">
              Lower numbers show first.
            </p>
          </div>
          <div className="lp-form-field lp-span">
            <button
              type="button"
              className="dash-pill"
              aria-pressed={g.form.isPublic}
              onClick={() => g.set("isPublic", !g.form.isPublic)}
            >
              <LuEye aria-hidden="true" /> Show on the site
            </button>
          </div>
        </section>
      </form>
    </DetailDrawer>
  );
};
