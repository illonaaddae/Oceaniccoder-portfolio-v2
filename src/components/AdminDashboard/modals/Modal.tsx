import React from "react";
import { DetailDrawer } from "../shell/DetailDrawer";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  theme: "light" | "dark";
  children: React.ReactNode;
  size?: "sm" | "md" | "lg";
}

/**
 * The dashboard's record forms (projects, skills, messages…), now in the side
 * drawer rather than a centred overlay: the redesign keeps one way of opening
 * a record. "lg" forms get the wide drawer, the rest the default width.
 */
export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  theme,
  children,
  size = "md",
}) => (
  <DetailDrawer
    open={isOpen}
    onClose={onClose}
    theme={theme}
    title={title}
    size={size === "lg" ? "wide" : "default"}
  >
    {children}
  </DetailDrawer>
);
