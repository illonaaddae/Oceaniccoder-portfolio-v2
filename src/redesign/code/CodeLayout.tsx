import { useState } from "react";
import { Outlet } from "react-router-dom";
import { MEETING_TYPES, PERSON } from "../data";
import { RdModeContext, useRdTheme, useRouteFocus } from "../shared";
import CodeFooter from "./CodeFooter";
import { CodeMenu } from "./CodeMenu";
import { SOCIAL } from "./social";
import Header, { ThemeButton } from "./Header";

const BASE = "/new/code";
const NAV = [
  { to: `${BASE}/projects`, label: "Projects" },
  { to: `${BASE}/about`, label: "About" },
  { to: `${BASE}/blog`, label: "Blog" },
  { to: `${BASE}/hello`, label: "Say hello" },
];

/* One short, true line under each page in the phone menu. */
const HINTS: Record<string, string> = {
  Home: `${PERSON.role}, ${PERSON.city}`,
  Projects: "Case studies and live sites",
  About: "Career, education and skills",
  Blog: "Articles",
  "Say hello": `Reply ${PERSON.replyTime}`,
};
const minutes = MEETING_TYPES.map((m) => parseInt(m.duration, 10));
const BOOK_HINT = `${Math.min(...minutes)} to ${Math.max(...minutes)} min, on Google Meet or Zoom`;

export default function CodeLayout() {
  const { resolved, choose } = useRdTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  useRouteFocus();

  return (
    <RdModeContext.Provider value={resolved}>
      <div className="rd code" data-niche="code" data-mode={resolved}>
        <a className="skip" href="#rd-main">
          Skip to content
        </a>

        <Header
          base={BASE}
          nav={NAV}
          resolved={resolved}
          choose={choose}
          onMenu={() => setMenuOpen(true)}
          menuOpen={menuOpen}
        />

        <CodeMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          items={[{ to: BASE, label: "Home" }, ...NAV].map((n) => ({
            ...n,
            hint: HINTS[n.label] ?? "",
          }))}
          book={{ to: `${BASE}/book`, label: "Book a call", hint: BOOK_HINT }}
          email={PERSON.email}
          socials={SOCIAL}
          themeControl={<ThemeButton resolved={resolved} choose={choose} withLabel />}
        />

        <main id="rd-main" tabIndex={-1}>
          <Outlet />
        </main>

        <CodeFooter />
      </div>
    </RdModeContext.Provider>
  );
}
