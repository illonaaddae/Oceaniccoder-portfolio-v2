import { Helmet } from "react-helmet-async";
import { SHARE_IMAGE, SITE_URL, type PageSeo } from "./seo";

type Props = PageSeo & {
  /** "article" for a blog post; every other page is a "website". */
  type?: "website" | "article";
};

/**
 * One page's head: title, description, its canonical address, and the Open
 * Graph and X card tags link previews read. index.html carries the home
 * page's copy for crawlers that don't run scripts; src/index.tsx drops it
 * before the app starts, so these are the only ones on the page.
 */
export default function PageMeta({ title, description, path, image, type = "website" }: Props) {
  const url = `${SITE_URL}${path}`;
  const shareImage = image ?? SHARE_IMAGE;
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content={type} />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={shareImage} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={shareImage} />
    </Helmet>
  );
}
