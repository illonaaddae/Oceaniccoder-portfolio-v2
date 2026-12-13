/* global HTMLMetaElement */
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { usePageEdges } from "./usePageEdges";

function Page({ mode }: { mode: "light" | "dark" }) {
  const ref = usePageEdges(mode);
  return (
    <div
      ref={ref}
      className="rd"
      style={{ ["--bg" as string]: mode === "dark" ? "rgb(0, 19, 33)" : "rgb(255, 255, 255)" }}
    />
  );
}

describe("usePageEdges", () => {
  let meta: HTMLMetaElement;
  beforeEach(() => {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#ffffff";
    document.head.appendChild(meta);
  });
  afterEach(() => {
    meta.remove();
    document.documentElement.removeAttribute("style");
    document.body.removeAttribute("style");
  });

  it("dark: the page edges, native controls and browser bar take the dark page colour", () => {
    render(<Page mode="dark" />);
    const html = document.documentElement;
    expect(html.style.backgroundColor).toBe("rgb(0, 19, 33)");
    expect(document.body.style.backgroundColor).toBe("rgb(0, 19, 33)");
    expect(html.style.colorScheme).toBe("dark");
    expect(meta.content).toBe("rgb(0, 19, 33)");
  });

  it("light: white edges and a light color scheme", () => {
    render(<Page mode="light" />);
    expect(document.documentElement.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(meta.content).toBe("rgb(255, 255, 255)");
  });

  it("follows a theme switch, and puts everything back on leaving the site", () => {
    const { rerender, unmount } = render(<Page mode="light" />);
    rerender(<Page mode="dark" />);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(meta.content).toBe("rgb(0, 19, 33)");
    unmount();
    expect(document.documentElement.style.backgroundColor).toBe("");
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.documentElement.style.colorScheme).toBe("");
    expect(meta.content).toBe("#ffffff");
  });
});
