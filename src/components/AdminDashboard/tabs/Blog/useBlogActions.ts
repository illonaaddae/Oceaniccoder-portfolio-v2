import React from "react";
import { BlogPost } from "@/types";
import { useDash } from "../../shell/DashContext";
import { useConfirm } from "../../ConfirmContext";
import { generateSlug } from "./utils";
import { shouldSendNewsletter } from "./newsletterTrigger";
import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "@/services/api/adminHeaders";

interface UseBlogActionsProps {
  blogPosts: BlogPost[];
  onAdd: (post: Partial<BlogPost>) => Promise<void>;
  onEdit: (id: string, post: Partial<BlogPost>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function useBlogActions({ blogPosts, onAdd, onEdit, onDelete }: UseBlogActionsProps) {
  const { toast } = useDash();
  const confirm = useConfirm();

  const handleSubmit = async (
    e: React.FormEvent,
    formData: Partial<BlogPost>,
    editingPost: BlogPost | null,
    onSuccess: () => void,
    setSubmitting: (v: boolean) => void,
  ) => {
    e.preventDefault();
    setSubmitting(true);
    const slug = formData.slug || generateSlug(formData.title);
    // Decided before the write, while editingPost still holds the pre-save
    // published state.
    let sendNewsletter = shouldSendNewsletter(editingPost, formData);

    // Going out to the list is irreversible, so it is never a side effect of
    // ticking a checkbox. Publishing without emailing stays available, and
    // cancelling abandons the save entirely rather than half-applying it.
    if (sendNewsletter) {
      const choice = await confirm({
        message: "Email this post to your subscribers?",
        description: `"${formData.title}" will be sent to everyone on your newsletter list. Emails cannot be recalled once sent.`,
        variant: "success",
        confirmLabel: "Continue",
        choiceLabel: "What should happen when this post is saved?",
        choices: [
          { value: "send", label: "Publish and email subscribers" },
          { value: "skip", label: "Publish without emailing" },
        ],
        defaultChoice: "send",
      });
      if (!choice) {
        setSubmitting(false);
        return;
      }
      sendNewsletter = choice === "send";
    }

    try {
      if (editingPost) {
        await onEdit(editingPost.$id, { ...formData, slug });
        toast.success(`Saved "${formData.title}".`);
      } else {
        await onAdd({ ...formData, slug });
        toast.success(`Created "${formData.title}".`);
      }

      if (sendNewsletter) {
        // Not awaited: the post is already saved and a slow broadcast should
        // not hold the modal open. The result is still surfaced — this used to
        // be console.warn only, so a failed send looked exactly like a
        // successful one.
        void broadcastNewPost({ ...formData, slug });
      }

      onSuccess();
    } catch (error) {
      console.error("Error saving blog post:", error);
      toast.error(
        editingPost ? "Couldn't save the post. Try again." : "Couldn't create the post. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Calls the newsletter endpoint as the signed-in admin (the SWA session
   * cookie; see adminHeaders).
   *
   * The endpoint mails a real subscriber list from a verified domain, so it
   * requires the admin.
   */
  const postNewsletter = async (post: Partial<BlogPost> & { slug: string }, mode?: "test") => {
    const headers = await adminHeaders();

    const res = await fetch(apiUrl("/api/send-newsletter"), {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: post.title,
        excerpt: post.excerpt,
        slug: post.slug,
        category: post.category,
        image: post.image,
        ...(mode ? { mode } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      throw new Error(detail.error || `Newsletter API returned ${res.status}`);
    }
    return res.json().catch(() => ({}));
  };

  /** Fires the Resend broadcast and reports the outcome. */
  const broadcastNewPost = async (post: Partial<BlogPost> & { slug: string }) => {
    try {
      await postNewsletter(post);
      toast.success("Newsletter sent to your subscribers.");
    } catch (err) {
      console.error("Newsletter send failed:", err);
      toast.error(
        err instanceof Error && err.message
          ? `Post saved, but the newsletter did not go out: ${err.message}`
          : "Post saved, but the newsletter did not go out.",
      );
    }
  };

  /**
   * Sends the post as it currently stands to the admin address only, so the
   * real email can be checked in an inbox before it reaches the list. The
   * recipient is chosen server-side and is never taken from the browser.
   */
  const sendTestNewsletter = async (formData: Partial<BlogPost>) => {
    if (!formData.title) {
      toast.error("Give the post a title before sending a test.");
      return;
    }
    try {
      const result = await postNewsletter(
        { ...formData, slug: formData.slug || generateSlug(formData.title) },
        "test",
      );
      toast.success(
        result?.sentTo ? `Test email sent to ${result.sentTo}.` : "Test email sent to you.",
      );
    } catch (err) {
      console.error("Newsletter test failed:", err);
      toast.error(err instanceof Error ? err.message : "Could not send the test email.");
    }
  };

  /** Resolves true once the post is gone, so the drawer knows to close. */
  const handleDelete = async (id: string): Promise<boolean> => {
    const p = blogPosts.find((post) => post.$id === id);
    const ok = await confirm({
      message: "Delete this post?",
      description: p?.title
        ? `"${p.title}" will be removed from the site for good.`
        : "This will permanently remove the post.",
      confirmLabel: "Delete post",
      cancelLabel: "Keep post",
      variant: "danger",
    });
    if (!ok) return false;
    try {
      await onDelete(id);
      toast.success(`Deleted "${p?.title}".`);
      return true;
    } catch (error) {
      console.error("Error deleting blog post:", error);
      toast.error("Couldn't delete the post. Try again.");
      return false;
    }
  };

  return { toast, handleSubmit, handleDelete, sendTestNewsletter };
}
