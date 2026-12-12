import {
  PRIVACY_DESCRIPTION,
  PRIVACY_LAST_UPDATED,
  PRIVACY_LAST_UPDATED_ISO,
  PRIVACY_LEAD,
  PRIVACY_SECTIONS,
  PRIVACY_TITLE,
  PrivacyBody,
} from "@/components/Privacy/privacyContent";
import {
  MAINTENANCE_DESCRIPTION,
  MAINTENANCE_LAST_UPDATED,
  MAINTENANCE_LAST_UPDATED_ISO,
  MAINTENANCE_LEAD,
  MAINTENANCE_SECTIONS,
  MAINTENANCE_TITLE,
  MaintenanceTermsBody,
} from "@/components/MaintenanceTerms/maintenanceTermsContent";
import LegalPage, { redesignLegalUi } from "./LegalPage";
import "./legal.css";
import { sitePath } from "../../base";

const privacyUi = redesignLegalUi(PRIVACY_SECTIONS);
const termsUi = redesignLegalUi(MAINTENANCE_SECTIONS);

export function CodePrivacy() {
  return (
    <LegalPage
      title={PRIVACY_TITLE}
      docTitle="Privacy · Illona Addae"
      description={PRIVACY_DESCRIPTION}
      lead={PRIVACY_LEAD}
      updated={PRIVACY_LAST_UPDATED}
      updatedIso={PRIVACY_LAST_UPDATED_ISO}
      sections={PRIVACY_SECTIONS}
      also={{ to: sitePath("maintenance-terms"), label: MAINTENANCE_TITLE }}
    >
      <PrivacyBody ui={privacyUi} />
    </LegalPage>
  );
}

export function CodeMaintenanceTerms() {
  return (
    <LegalPage
      title={MAINTENANCE_TITLE}
      docTitle="Maintenance plan terms · Illona Addae"
      description={MAINTENANCE_DESCRIPTION}
      lead={MAINTENANCE_LEAD}
      updated={MAINTENANCE_LAST_UPDATED}
      updatedIso={MAINTENANCE_LAST_UPDATED_ISO}
      sections={MAINTENANCE_SECTIONS}
      also={{ to: sitePath("privacy"), label: PRIVACY_TITLE }}
    >
      <MaintenanceTermsBody ui={termsUi} />
    </LegalPage>
  );
}
