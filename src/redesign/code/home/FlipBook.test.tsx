import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FlipBook from "./FlipBook";

const pages = [
  { label: "Intro", content: <p>First page</p> },
  { label: "Projects", content: <p>Second page</p> },
  { label: "Links", content: <p>Last page</p> },
];

describe("FlipBook", () => {
  it("names each page and where you are", () => {
    render(<FlipBook pages={pages} />);
    expect(screen.getByRole("group", { name: "Page 1 of 3: Intro" })).toHaveTextContent(
      "First page",
    );
    expect(screen.getByRole("group", { name: "Page 3 of 3: Links" })).toBeInTheDocument();
    expect(screen.getByText("Intro", { selector: ".fl-where" })).toBeInTheDocument();
  });

  it("starts with back off and next naming the next page", () => {
    render(<FlipBook pages={pages} />);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page: Projects" })).toBeEnabled();
  });
});
