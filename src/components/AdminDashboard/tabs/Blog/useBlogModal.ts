import { useRef, useState } from "react";
import { BlogPost } from "@/types";
import { DEFAULT_FORM_DATA } from "./constants";
import { postToFormData } from "./formHelpers";

export function useBlogModal() {
  const [showModal, setShowModal] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [formData, setFormData] = useState<Partial<BlogPost>>({
    ...DEFAULT_FORM_DATA,
  });
  const [tagInput, setTagInput] = useState("");
  const [showContentImageUpload, setShowContentImageUpload] = useState(false);
  // What the form held when it opened, to tell whether closing loses anything.
  const opened = useRef("");

  const blank = (): Partial<BlogPost> => ({
    ...DEFAULT_FORM_DATA,
    publishedAt: new Date().toISOString().split("T")[0],
  });

  const resetForm = () => {
    setFormData(blank());
    setTagInput("");
    setShowContentImageUpload(false);
  };

  const openEditModal = (post: BlogPost) => {
    setEditingPost(post);
    const data = postToFormData(post);
    opened.current = JSON.stringify(data);
    setFormData(data);
    setTagInput("");
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingPost(null);
    resetForm();
  };

  const openNewPostModal = () => {
    resetForm();
    opened.current = JSON.stringify(blank());
    setEditingPost(null);
    setShowModal(true);
  };

  // A typed but unadded tag counts too: it would be lost on close. The read
  // time fills itself in from the body, so on its own it is not an edit.
  const isDirty = () => {
    const was = JSON.parse(opened.current || "{}") as Partial<BlogPost>;
    const now = was.readTime ? formData : { ...formData, readTime: was.readTime };
    return JSON.stringify(now) !== opened.current || tagInput.trim() !== "";
  };

  return {
    showModal,
    isDirty,
    editingPost,
    formData,
    setFormData,
    tagInput,
    setTagInput,
    showContentImageUpload,
    setShowContentImageUpload,
    resetForm,
    openEditModal,
    closeModal,
    openNewPostModal,
  };
}
