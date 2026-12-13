/** The article page's placeholder, shown while a post (or its page code) loads. */
export default function ArticleSkeleton() {
  return (
    <section className="wrap p-top bl-article">
      <div
        className="bl-article-skeleton"
        role="status"
        aria-live="polite"
        aria-label="Loading article"
        aria-busy="true"
      >
        <span />
        <span />
        <span />
        <span />
      </div>
    </section>
  );
}
