import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { lazyWithReload } from "@/utils/lazyWithReload";
import "./redesign.css";
import "./code/code.css";
import "./pages.css";
import "./code/blog.css";
import "./hello.css";
import "./brief.css";
import "./code/home/home.css";
import { sitePath } from "./base";
import CodeLayout from "./code/CodeLayout";
import CodeHome from "./code/CodeHome";
import CodeWork from "./code/CodeWork";
import CodeAbout from "./code/CodeAbout";
import CodeCase from "./code/CodeCase";
import CodeBlog from "./code/CodeBlog";
import ArticleSkeleton from "./code/blog/ArticleSkeleton";
import BookPage from "./BookPage";
import HelloPage from "./HelloPage";
import { KindWordsPage } from "./code/KindWords";
import BriefPage from "./BriefPage";
import CodeNotFound from "./code/CodeNotFound";
import { CodeMaintenanceTerms, CodePrivacy } from "./code/legal/CodeLegal";

/* The article page brings the markdown renderer (about 150 KB), so it loads
   only when a post is opened, not with every page of the site. */
const CodeBlogPost = lazyWithReload("CodeBlogPost", () => import("./code/CodeBlogPost"));

/* The links page and its styles load only on /links, not with every page. */
const LinksPage = lazyWithReload("LinksPage", () => import("./links/LinksPage"));

/* Design previews with sample data, for development only: in a production
   build these are null and their code is left out. */
const DevPreviews = import.meta.env.DEV ? lazy(() => import("./DevPreviews")) : null;
const KindWordsPreview = import.meta.env.DEV
  ? lazy(() => import("./code/KindWords").then((m) => ({ default: m.KindWordsPreview })))
  : null;

/**
 * The admin dashboard styles anything under html[data-theme] and html.dark.
 * Step out of that while the site is open (after an in-app trip from the
 * dashboard), and put it back on the way out.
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
      else html.removeAttribute("data-theme");
      if (dark) html.classList.add("dark");
    };
  }, []);
}

/** The site was previewed at /new/code; old preview links land on the same page here. */
function FromPreviewAddress() {
  const { pathname, search, hash } = useLocation();
  const rest = pathname.replace(/^\/new\/code\/?/i, "");
  return <Navigate to={`${sitePath(rest)}${search}${hash}`} replace />;
}

/** The site: every page outside the admin dashboard and the client documents. */
export default function RedesignApp() {
  useLeaveLiveTheme();
  return (
    <Routes>
      {DevPreviews && (
        <Route
          path="/new/*"
          element={
            <Suspense fallback={null}>
              <DevPreviews />
            </Suspense>
          }
        />
      )}
      <Route path="/new/code/*" element={<FromPreviewAddress />} />
      {/* Her link-in-bio page stands alone, outside the site's header and footer. */}
      <Route
        path="links"
        element={
          <Suspense fallback={null}>
            <LinksPage />
          </Suspense>
        }
      />
      <Route path="/" element={<CodeLayout />}>
        <Route index element={<CodeHome />} />
        <Route path="projects" element={<CodeWork />} />
        <Route path="work" element={<Navigate to={sitePath("projects")} replace />} />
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
        <Route path="hello" element={<HelloPage />} />
        <Route path="kind-words" element={<KindWordsPage />} />
        {KindWordsPreview && (
          <Route
            path="kind-words-preview"
            element={
              <Suspense fallback={null}>
                <KindWordsPreview />
              </Suspense>
            }
          />
        )}
        <Route path="brief" element={<BriefPage />} />
        {/* Services was dropped from the new site (2026-12-11); old links land on the brief. */}
        <Route path="services" element={<Navigate to={sitePath("brief")} replace />} />
        <Route path="privacy" element={<CodePrivacy />} />
        <Route path="maintenance-terms" element={<CodeMaintenanceTerms />} />
        <Route path="*" element={<CodeNotFound />} />
      </Route>
    </Routes>
  );
}
