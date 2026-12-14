import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useTabParam } from "./useTabParam";

function setup(url: string, isReadOnly = false) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  );
  return renderHook(
    () => {
      const [tab, setTab] = useTabParam(isReadOnly);
      const loc = useLocation();
      return { tab, setTab, search: loc.search };
    },
    { wrapper },
  );
}

describe("useTabParam", () => {
  it("opens Overview when the address names no tab", () => {
    expect(setup("/admin/dashboard").result.current.tab).toBe("overview");
  });

  it("opens the tab named in the address", () => {
    expect(setup("/admin/dashboard?tab=quotes").result.current.tab).toBe("quotes");
  });

  it("ignores a tab that doesn't exist", () => {
    expect(setup("/admin/dashboard?tab=nope").result.current.tab).toBe("overview");
  });

  it("won't open a private tab on the read-only page", () => {
    expect(setup("/dashboard?tab=finance", true).result.current.tab).toBe("overview");
    expect(setup("/dashboard?tab=blog", true).result.current.tab).toBe("blog");
  });

  it("writes the chosen tab to the address and keeps other params", () => {
    const { result } = setup("/admin/dashboard?x=1");
    act(() => result.current.setTab("invoices"));
    expect(result.current.tab).toBe("invoices");
    expect(result.current.search).toBe("?x=1&tab=invoices");
  });

  it("drops the param for Overview, so the plain address stays plain", () => {
    const { result } = setup("/admin/dashboard?tab=blog");
    act(() => result.current.setTab("overview"));
    expect(result.current.search).toBe("");
  });
});
