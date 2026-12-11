import React from "react";
import { Helmet } from "react-helmet-async";
import { liveLegalUi } from "../legal/legalUi";
import { PRIVACY_DESCRIPTION, PRIVACY_LEAD, PRIVACY_TITLE, PrivacyBody } from "./privacyContent";

/**
 * Public privacy notice at /privacy. The wording lives in privacyContent.tsx,
 * shared with the redesign.
 */

const PrivacyPage: React.FC = () => (
  <div
    className="min-h-dvh pt-28 pb-20"
    style={{
      background:
        "linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-primary) 50%, var(--bg-tertiary) 100%)",
    }}
  >
    <Helmet>
      <title>Privacy · OceanicCoder</title>
      <meta name="description" content={PRIVACY_DESCRIPTION} />
      <meta property="og:title" content="Privacy · OceanicCoder" />
      <meta property="og:description" content={PRIVACY_DESCRIPTION} />
      <meta property="og:url" content="https://oceaniccoder.dev/privacy" />
    </Helmet>

    <article className="container mx-auto px-6 max-w-3xl space-y-10 text-base leading-relaxed text-[var(--text-secondary)]">
      <header className="space-y-4">
        <h1 className="text-4xl md:text-5xl font-bold text-[var(--text-primary)]">
          {PRIVACY_TITLE}
        </h1>
        <p className="text-lg">{PRIVACY_LEAD}</p>
      </header>

      <PrivacyBody ui={liveLegalUi} />
    </article>
  </div>
);

export default PrivacyPage;
