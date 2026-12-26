import { PERSON } from "../data";
import { SITE_URL } from "../seo";

/** vCard text values escape backslashes, commas, semicolons and newlines. */
const esc = (value: string) => value.replace(/([\\,;])/g, "\\$1").replace(/\r?\n/g, "\\n");

/** Her contact card (vCard 3.0), with CRLF line ends as the format asks. */
export function buildVCard(): string {
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N:Addae;Illona;;;",
    "FN:Illona Addae",
    `TITLE:${esc(PERSON.role)}`,
    `EMAIL;TYPE=INTERNET:${PERSON.email}`,
    `URL:${SITE_URL}`,
    "END:VCARD",
    "",
  ].join("\r\n");
}

/** Downloads the card as illona-addae.vcf. */
export function downloadVCard(): void {
  const url = URL.createObjectURL(new Blob([buildVCard()], { type: "text/vcard" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "illona-addae.vcf";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before the URL goes.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
