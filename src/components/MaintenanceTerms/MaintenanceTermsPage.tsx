import React from "react";
import { Helmet } from "react-helmet-async";
import { liveLegalUi } from "../legal/legalUi";
import {
  MAINTENANCE_DESCRIPTION,
  MAINTENANCE_LEAD,
  MAINTENANCE_TITLE,
  MaintenanceTermsBody,
} from "./maintenanceTermsContent";

/**
 * Terms for paid maintenance plans, at /maintenance-terms. The wording lives in
 * maintenanceTermsContent.tsx, shared with the redesign.
 */

const TITLE = `${MAINTENANCE_TITLE} · OceanicCoder`;

const MaintenanceTermsPage: React.FC = () => (
  <div
    className="min-h-dvh pt-28 pb-20"
    style={{
      background:
        "linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-primary) 50%, var(--bg-tertiary) 100%)",
    }}
  >
    <Helmet>
      <title>{TITLE}</title>
      <meta name="description" content={MAINTENANCE_DESCRIPTION} />
      <meta property="og:title" content={TITLE} />
      <meta property="og:description" content={MAINTENANCE_DESCRIPTION} />
      <meta property="og:url" content="https://oceaniccoder.dev/maintenance-terms" />
    </Helmet>

    <article className="container mx-auto px-6 max-w-3xl space-y-10 text-base leading-relaxed text-[var(--text-secondary)]">
      <header className="space-y-4">
        <h1 className="text-4xl md:text-5xl font-bold text-[var(--text-primary)]">
          {MAINTENANCE_TITLE}
        </h1>
        <p className="text-lg">{MAINTENANCE_LEAD}</p>
      </header>

      <MaintenanceTermsBody ui={liveLegalUi} />
    </article>
  </div>
);

export default MaintenanceTermsPage;
