import { describe, expect, it } from "vitest";
import { PERSON } from "../data";
import { buildVCard } from "./vcard";

describe("buildVCard", () => {
  it("is her contact card in vCard 3.0, one CRLF line per field", () => {
    expect(buildVCard()).toBe(
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:Addae;Illona;;;",
        "FN:Illona Addae",
        `TITLE:${PERSON.role}`,
        `EMAIL;TYPE=INTERNET:${PERSON.email}`,
        "URL:https://oceaniccoder.dev",
        "END:VCARD",
        "",
      ].join("\r\n"),
    );
  });

  it("takes the title and email from PERSON", () => {
    expect(buildVCard()).toContain("TITLE:Software engineer\r\n");
    expect(buildVCard()).toContain("EMAIL;TYPE=INTERNET:hello@oceaniccoder.dev\r\n");
  });
});
