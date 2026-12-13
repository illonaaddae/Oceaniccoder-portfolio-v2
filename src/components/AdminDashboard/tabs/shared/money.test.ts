import { describe, it, expect } from "vitest";
import { cedisFirst } from "./money";

describe("cedisFirst", () => {
  it("puts cedis first at full size and makes other currencies smaller", () => {
    expect(
      cedisFirst([
        { currency: "USD", amount: 3000 },
        { currency: "GHS", amount: 2000 },
      ]),
    ).toEqual([
      { currency: "GHS", amount: 2000, minor: false },
      { currency: "USD", amount: 3000, minor: true },
    ]);
  });

  it("keeps every line full size when there are no cedis", () => {
    expect(cedisFirst([{ currency: "USD", amount: 5 }])).toEqual([
      { currency: "USD", amount: 5, minor: false },
    ]);
  });
});
