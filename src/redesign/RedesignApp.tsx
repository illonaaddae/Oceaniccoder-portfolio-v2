import { lazy, Suspense, useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Navigate, Route, Routes } from "react-router-dom";
import "./redesign.css";
import "./code/code.css";
import "./pages.css";
import "./code/blog.css";
import "./hello.css";
import "./brief.css";
import "./code/home/home.css";
import CodeLayout from "./code/CodeLayout";
import CodeHome from "./code/CodeHome";
import CodeWork from "./code/CodeWork";
import CodeAbout from "./code/CodeAbout";
import CodeCase from "./code/CodeCase";
import CodeBlog from "./code/CodeBlog";
import ArticleSkeleton from "./code/blog/ArticleSkeleton";
import BookPage from "./BookPage";
import HelloPage from "./HelloPage";
import { KindWordsPage, KindWordsPreview } from "./code/KindWords";
import ShareCard from "./code/preview/ShareCard";
import BriefPage from "./BriefPage";
import CheckoutPreview from "./pay/CheckoutPreview";
import QuotePreview from "./pay/QuotePreview";
import ReceiptPreview from "./pay/ReceiptPreview";
import InvoicePreview from "./pay/InvoicePreview";
import InvoicePayPreview from "./pay/InvoicePayPreview";
import PlanPreview from "./plan/PlanPreview";
import PaidPreview from "./pay/PaidPreview";
import CodeNotFound from "./code/CodeNotFound";
import { CodeMaintenanceTerms, CodePrivacy } from "./code/legal/CodeLegal";

/* The article page brings the markdown renderer (about 150 KB), so it loads
   only when a post is opened, not with every page of the site. */
const CodeBlogPost = lazy(() => import("./code/CodeBlogPost"));

/**
 * The redesign, mounted at /new/code so it can be compared with the live site
 * while it is built. One site, one look.
 */
/**
 * The live site styles anything under html[data-theme] and html.dark. Step out
 * of that while the preview is open, and put it back on the way out.
 */
function useLeaveLiveTheme() {
  useEffect(() => {
    const html = document.documentElement;
    const theme = html.getAttribute("data-theme");
    const dark = html.classList.contains("dark");
    html.setAttribute("data-theme", "redesign");
    html.classList.remove("dark");
    return () => {
      if (theme) html.setAttribute("data-theme", theme);
      if (dark) html.classList.add("dark");
    };
  }, []);
}

export default function RedesignApp() {
  useLeaveLiveTheme();
  return (
    <>
      <Helmet>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <Routes>
        <Route path="/new" element={<Navigate to="/new/code" replace />} />
        {/* Design preview of the client checkout; sample data, nothing is charged. */}
        <Route path="/new/pay-preview" element={<CheckoutPreview />} />
        {/* Design preview of the client quote page; sample data, nothing is saved. */}
        <Route path="/new/quote-preview" element={<QuotePreview />} />
        {/* Design preview of the paid page states; sample data, nothing is charged. */}
        <Route path="/new/paid-preview" element={<PaidPreview />} />
        <Route path="/new/receipt-preview" element={<ReceiptPreview />} />
        <Route path="/new/invoice-preview" element={<InvoicePreview />} />
        <Route path="/new/invoice-pay-preview" element={<InvoicePayPreview />} />
        <Route path="/new/plan-preview" element={<PlanPreview />} />
        {/* The share image, drawn at 1200 × 630 to save as public/og-image.png. */}
        <Route path="/new/share-card" element={<ShareCard />} />
        <Route path="/new/code" element={<CodeLayout />}>
          <Route index element={<CodeHome />} />
          <Route path="projects" element={<CodeWork />} />
          <Route path="work" element={<Navigate to="/new/code/projects" replace />} />
          <Route path="projects/:slug" element={<CodeCase />} />
          <Route path="about" element={<CodeAbout />} />
          <Route path="blog" element={<CodeBlog />} />
          <Route
            path="blog/:slug"
            element={
              <Suspense fallback={<ArticleSkeleton />}>
                <CodeBlogPost />
              </Suspense>
            }
          />
          <Route path="book" element={<BookPage niche="code" />} />
          <Route path="hello" element={<HelloPage niche="code" />} />
          <Route path="kind-words" element={<KindWordsPage />} />
          {/* Design preview of the About section with sample notes. */}
          <Route path="kind-words-preview" element={<KindWordsPreview />} />
          <Route path="brief" element={<BriefPage niche="code" />} />
          {/* Services was dropped from the new site (2026-12-11); old links land on the brief. */}
          <Route path="services" element={<Navigate to="/new/code/brief" replace />} />
          <Route path="privacy" element={<CodePrivacy />} />
          <Route path="maintenance-terms" element={<CodeMaintenanceTerms />} />
          <Route path="*" element={<CodeNotFound />} />
        </Route>
        <Route path="*" element={<Navigate to="/new/code" replace />} />
      </Routes>
    </>
  );
}
