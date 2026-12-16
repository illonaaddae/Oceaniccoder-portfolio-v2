import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArticleBody } from "./ArticleBody";

const CNBC = "https://www.cnbc.com/2026/08/27/nvidia-hugging-face-acquisition.html";

describe("ArticleBody links", () => {
  it("shows a link alone on its line the same way as one inside a sentence", () => {
    render(<ArticleBody content={`Reported in August.\n\n${CNBC}\n\nMore text.`} />);
    const link = screen.getByRole("link", {
      name: "View Nvidia hugging face acquisition on cnbc.com (opens in a new tab)",
    });
    expect(link).toHaveClass("bl-view");
    expect(link).toHaveTextContent("View on cnbc.com");
    expect(link).toHaveAttribute("href", CNBC);
    expect(document.querySelector(".bl-source")).toBeNull();
  });

  it("keeps the words of a described link alone on its line", () => {
    render(<ArticleBody content={`[Read the CNBC report](${CNBC})`} />);
    const link = screen.getByRole("link", {
      name: "Read the CNBC report, cnbc.com (opens in a new tab)",
    });
    expect(link).toHaveClass("bl-view");
    expect(link).toHaveTextContent("Read the CNBC report");
  });
});

// The phone lede rule targets `.bl-prose > p:first-child` and
// `.bl-prose > blockquote:first-child`, so the body's first block has to be a
// direct child of .bl-prose (a wrapper would silently drop the lede).
describe("ArticleBody opening block", () => {
  it("puts an opening paragraph straight under .bl-prose", () => {
    const { container } = render(<ArticleBody content={"Opening line.\n\nMore."} />);
    expect(container.querySelector(".bl-prose > p:first-child")).toHaveTextContent("Opening line.");
  });

  it("puts an opening quote straight under .bl-prose", () => {
    const { container } = render(<ArticleBody content={"> Opening quote.\n\nMore."} />);
    expect(container.querySelector(".bl-prose > blockquote:first-child")).not.toBeNull();
  });

  it("gives a post that opens with a heading no lede paragraph", () => {
    const { container } = render(<ArticleBody content={"## A heading\n\nA paragraph."} />);
    expect(container.querySelector(".bl-prose > p:first-child")).toBeNull();
    expect(container.querySelector(".bl-prose > blockquote:first-child")).toBeNull();
  });
});
