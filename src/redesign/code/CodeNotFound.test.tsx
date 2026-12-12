import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import CodeNotFound from "./CodeNotFound";

vi.mock("@/services/api", () => ({
  getBlogPosts: () =>
    Promise.resolve([
      { $id: "1", slug: "nvidia-is-buying-hugging-face", title: "Nvidia is buying Hugging Face" },
    ]),
}));
vi.mock("../projectsLive", () => ({
  useClientProjects: () => ({ projects: [], settled: true }),
}));

describe("CodeNotFound", () => {
  it("renders for an unknown path under the code route", () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/does-not-exist"]}>
          <div className="rd code">
            <Routes>
              <Route path="/*" element={<CodeNotFound />} />
            </Routes>
          </div>
        </MemoryRouter>
      </HelmetProvider>,
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nothing lives at this address.",
    );
    expect(screen.getByText("/does-not-exist")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Projects/ })).toHaveAttribute("href", "/projects");
  });
});

describe("CodeNotFound suggestions", () => {
  it("lists the closest post for a mistyped blog address", async () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={["/blog/hugging-face"]}>
          <Routes>
            <Route path="/*" element={<CodeNotFound />} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>,
    );
    const first = await screen.findByRole("link", { name: /Nvidia is buying Hugging Face/ });
    expect(first).toHaveAttribute("href", "/blog/nvidia-is-buying-hugging-face");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Closest to it on this site",
    );
  });
});
