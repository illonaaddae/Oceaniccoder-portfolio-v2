import React, { useId } from "react";
import { LuGithub, LuKeyRound, LuShieldCheck } from "react-icons/lu";
import { Facts } from "./shared/listKit";
import "./Storage/storage.css";

interface SettingsTabProps {
  /** Kept for callers; the page takes its theme from the dashboard root. */
  theme?: "light" | "dark";
}

/** The dashboard's own account: sign-in, password and two-factor are GitHub's. */
export const SettingsTab: React.FC<SettingsTabProps> = () => {
  const headingId = useId();
  return (
    <div className="cw lp sto-set">
      <header className="cw-head">
        <div className="cw-head-text">
          <h1>Settings</h1>
        </div>
      </header>

      <section className="ov-panel" aria-labelledby={headingId}>
        <div className="ov-ph">
          <span className="ov-chip" aria-hidden="true">
            <LuKeyRound />
          </span>
          <h2 id={headingId} className="ov-ph-title">
            Sign-in
          </h2>
        </div>
        <Facts
          facts={[
            { icon: LuGithub, label: "Sign in with", value: "GitHub" },
            {
              icon: LuShieldCheck,
              label: "Password and two-factor",
              value: "Managed on GitHub",
            },
          ]}
        />
      </section>
    </div>
  );
};
