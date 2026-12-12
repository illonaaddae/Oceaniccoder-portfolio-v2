/** One name per certificate issuer, shared by the home page and About. */

/** Spellings saved in the dashboard that name the same platform. */
const SAME_AS: Record<string, string> = {
  // Saved under these names; the certificates are on frontendmasters.com.
  "Master.dev": "Frontend Masters",
  "Masters.dev": "Frontend Masters",
};

/** The issuer as a reader knows it, with stray spaces and spellings tidied. */
export const issuerLabel = (issuer: string) => SAME_AS[issuer.trim()] ?? issuer.trim();

/** The platform name the live site's logo map knows each issuer by. */
const LOGO_NAME: Record<string, string> = {
  "Amazon Web Services": "AWS",
  "Google, on Coursera": "Coursera",
};

export const logoPlatform = (issuer: string) => {
  const name = issuerLabel(issuer);
  return LOGO_NAME[name] ?? name;
};
