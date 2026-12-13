import React, { FC } from "react";

/** Client documents (quotes, invoice pay pages, receipts, plan pages), which bring their own small header. */
export const isClientDocumentPath = (pathname: string) =>
  pathname.startsWith("/q/") ||
  pathname.startsWith("/pay/") ||
  pathname.startsWith("/receipt/") ||
  pathname.startsWith("/plan/");

/**
 * The <main> landmark for the admin dashboard and the client documents, which
 * bring their own frame. The dashboard's dialogs return focus here when their
 * trigger is gone, hence the id and tabIndex.
 */
const MainLayout: FC<{ children: React.ReactNode }> = ({ children }) => (
  <main id="main-content" tabIndex={-1} className="outline-none">
    {children}
  </main>
);

export default MainLayout;
