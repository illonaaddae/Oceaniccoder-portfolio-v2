import type React from "react";

export interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  label?: string;
  className?: string;
  accept?: string;
  maxSizeMB?: number;
  theme?: "light" | "dark";
  allowPdf?: boolean;
  /** Pass true if the current value is a PDF */
  isPdfValue?: boolean;
  /** A picture of the PDF's first page, shown in place of the file icon. */
  pdfPreview?: string;
  /** A line under the current file, such as the state of that picture. */
  note?: React.ReactNode;
}
