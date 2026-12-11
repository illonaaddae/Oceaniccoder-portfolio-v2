import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ArticleBody } from "../CodeBlogPost";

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
