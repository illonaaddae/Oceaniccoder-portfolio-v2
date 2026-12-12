import "./logoPreview.css";

/*
 * Design preview: the site header with Illona's logo, three ways, beside how
 * it is now, in light and dark. Static markup with the real header's
 * classes; nothing here is used by the site yet.
 */

const OPTIONS = [
  { id: "now", title: "Now", note: "Your name only." },
  {
    id: "mark",
    title: "A. Wave mark in the site's colours, with your name",
    note: "Your logo's wave in a circle, drawn in the site's teal so it matches light and dark.",
  },
  {
    id: "icon",
    title: "B. Your blue logo icon, with your name",
    note: "The round blue icon from your logo as it is, beside your name.",
  },
  {
    id: "full",
    title: "C. Your full Oceaniccoder logo",
    note: "The whole logo (icon and Oceaniccoder) in place of your name. Your name stays big in the hero.",
  },
] as const;

function Brand({ id }: { id: (typeof OPTIONS)[number]["id"] }) {
  if (id === "full")
    return (
      <img
        className="lp-full"
        src="/images/logo/Oceaniccoder-logo.webp"
        alt="Oceaniccoder"
        width={111}
        height={32}
      />
    );
  return (
    <>
      {id === "mark" && <span className="lp-mark" aria-hidden="true" />}
      {id === "icon" && (
        <img
          className="lp-icon"
          src="/images/logo/Oceaniccoder-logo.webp"
          alt=""
          width={32}
          height={32}
        />
      )}
      Illona Addae
    </>
  );
}

export default function LogoPreview() {
  return (
    <main className="lp">
      <h1 className="lp-h1">Logo in the header: preview</h1>
      {OPTIONS.map((o) => (
        <section key={o.id} className="lp-option" aria-labelledby={`lp-${o.id}`}>
          <h2 id={`lp-${o.id}`} className="lp-title">
            {o.title}
          </h2>
          <p className="lp-note">{o.note}</p>
          {(["light", "dark"] as const).map((mode) => (
            <div key={mode} className="rd code lp-frame" data-niche="code" data-mode={mode}>
              <header className="c-head lp-head">
                <div className="c-head-row">
                  <span className="c-head-name lp-brand">
                    <Brand id={o.id} />
                  </span>
                  <nav className="c-head-nav lp-nav" aria-label={`${o.title}, ${mode}`}>
                    <span>Projects</span>
                    <span>About</span>
                    <span>Blog</span>
                  </nav>
                  <div className="c-head-end">
                    <span className="rd-btn rd-btn-secondary c-head-book">Book a call</span>
                  </div>
                </div>
              </header>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
