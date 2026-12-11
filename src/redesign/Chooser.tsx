import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { PERSON, PROJECTS } from "./data";
import { RdModeContext, useRdTheme } from "./shared";

/** Preview-only page: pick which niche to walk through. Not part of either design. */
export default function Chooser() {
  const { resolved } = useRdTheme();
  const waw = PROJECTS[0];
  return (
    <RdModeContext.Provider value={resolved}>
      <div className="rd chooser" data-niche="code" data-mode={resolved}>
        <Helmet>
          <title>Redesign preview · oceaniccoder.dev</title>
        </Helmet>
        <main id="rd-main" className="wrap ch-main">
          <h1 className="ch-title">Two directions for oceaniccoder.dev</h1>
          <p className="muted ch-sub">
            Same pages, same work, same booking. Two different worlds. Open one and walk through it
            like a visitor would: home, a project, then booking a call.
          </p>
          <ul className="ch-grid">
            <li>
              <Link to="/new/series" className="ch-card ch-series">
                <img src={PERSON.photos.headshot} alt="" width={895} height={1067} />
                <span className="ch-card-text">
                  <strong>The Series</strong>
                  <span>Your work as a show. Projects are episodes. Dark first.</span>
                </span>
              </Link>
            </li>
            <li>
              <Link to="/new/code" className="ch-card ch-code">
                <img
                  src={(resolved === "dark" && waw.desktop!.dark) || waw.desktop!.src}
                  alt=""
                  width={1440}
                  height={900}
                />
                <span className="ch-card-text">
                  <strong>Code becomes page</strong>
                  <span>The site as a web document you can open up. Light first.</span>
                </span>
              </Link>
            </li>
          </ul>
          <p className="mono muted ch-note">
            Preview only. The live site is unchanged. A small dock bottom left switches niche on any
            page.
          </p>
        </main>
      </div>
    </RdModeContext.Provider>
  );
}
