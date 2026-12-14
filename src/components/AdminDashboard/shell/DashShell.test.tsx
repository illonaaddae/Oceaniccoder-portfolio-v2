/* global HTMLDialogElement */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DashShell } from "./DashShell";
import { useTabParam } from "./useTabParam";

// jsdom has <dialog> but not its modal methods.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

function Where() {
  const { search } = useLocation();
  return <output data-testid="where">{search}</output>;
}

function Harness({
  isReadOnly = false,
  onSignOut,
  counts,
}: {
  isReadOnly?: boolean;
  onSignOut?: () => void;
  counts?: Record<string, number>;
}) {
  const [tab, setTab] = useTabParam(isReadOnly);
  return (
    <DashShell
      tab={tab}
      onTab={setTab}
      isReadOnly={isReadOnly}
      theme="light"
      onToggleTheme={() => {}}
      onSignOut={onSignOut}
      counts={counts}
    >
      <p>page for {tab}</p>
    </DashShell>
  );
}

function renderShell(path = "/admin/dashboard", props: Parameters<typeof Harness>[0] = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Harness {...props} />
      <Where />
    </MemoryRouter>,
  );
}

const rail = () => screen.getByRole("navigation", { name: "Sections" });
const where = () => screen.getByTestId("where").textContent;

describe("DashShell", () => {
  it("shows the six groups in the rail and marks the open one", () => {
    renderShell("/admin/dashboard?tab=quotes");
    const links = within(rail()).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Today",
      "Clients and money",
      "Site",
      "About page",
      "Me",
      "System",
    ]);
    expect(within(rail()).getByRole("link", { name: "Clients and money" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("lists the open group's tabs in the column, the open tab marked as the page", () => {
    renderShell("/admin/dashboard?tab=quotes");
    const col = screen.getByRole("navigation", { name: "Clients and money" });
    const items = within(col).getAllByRole("link");
    expect(items.map((l) => l.textContent)).toEqual([
      "Client work",
      "Quotes",
      "Invoices",
      "Payments",
      "Maintenance",
      "Emails",
      "Money report",
    ]);
    expect(within(col).getByRole("link", { name: "Quotes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(col).getByRole("link", { name: "Invoices" })).toHaveAttribute(
      "href",
      "/admin/dashboard?tab=invoices",
    );
  });

  it("opens a tab from the column and keeps it in the address", () => {
    renderShell("/admin/dashboard?tab=quotes");
    const col = screen.getByRole("navigation", { name: "Clients and money" });
    fireEvent.click(within(col).getByRole("link", { name: "Payments" }));
    expect(where()).toBe("?tab=payments");
    expect(screen.getByText("page for payments")).toBeInTheDocument();
    expect(document.title).toBe("Payments · Dashboard");
  });

  it("takes the rail back to the tab last open in that group", () => {
    renderShell("/admin/dashboard?tab=invoices");
    fireEvent.click(within(rail()).getByRole("link", { name: "Site" }));
    expect(where()).toBe("?tab=projects");
    fireEvent.click(within(rail()).getByRole("link", { name: "Clients and money" }));
    expect(where()).toBe("?tab=invoices");
  });

  it("shows the About page's five tabs above the page, and names the open one", () => {
    renderShell("/admin/dashboard?tab=skills");
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(crumbs)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual(["About page", "Skills"]);
    expect(within(crumbs).getByRole("link", { name: "About page" })).toHaveAttribute(
      "href",
      "/admin/dashboard?tab=about",
    );
    expect(within(crumbs).getByText("Skills").closest("[aria-current]")).toHaveAttribute(
      "aria-current",
      "page",
    );
    const sub = screen.getByRole("navigation", { name: "About page tabs" });
    expect(
      within(sub)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["About", "Skills", "Certifications", "Education", "Journey"]);
    expect(within(sub).getByRole("link", { name: "Skills" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("shows where she is as a breadcrumb: the group, then the page", () => {
    renderShell("/admin/dashboard?tab=quotes");
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "Clients and money" })).toHaveAttribute(
      "href",
      "/admin/dashboard?tab=client-work",
    );
    expect(within(crumbs).getByText("Quotes").closest("[aria-current]")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("counts what's waiting beside the tab and in the rail's name", () => {
    renderShell("/admin/dashboard", { counts: { messages: 3 } });
    const col = screen.getByRole("navigation", { name: "Today" });
    expect(within(col).getByRole("link", { name: /Messages/ })).toHaveTextContent(
      "Messages3 waiting",
    );
    expect(within(rail()).getByRole("link", { name: "Today, 3 waiting" })).toBeInTheDocument();
  });

  it("hides the private groups and Bookings on the read-only dashboard", () => {
    renderShell("/dashboard", { isReadOnly: true });
    expect(
      within(rail())
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Today", "Site", "About page"]);
    const col = screen.getByRole("navigation", { name: "Today" });
    expect(
      within(col)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Overview", "Messages"]);
    const quick = screen.getByRole("navigation", { name: "Quick" });
    expect(within(quick).queryByRole("link", { name: /Bookings/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("hides and shows the column, remembering the choice", () => {
    window.localStorage.removeItem("oc-admin-sidebar-collapsed");
    renderShell("/admin/dashboard");
    const toggle = screen.getByRole("button", { name: "Tab names" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(window.localStorage.getItem("oc-admin-sidebar-collapsed")).toBe("true");
    window.localStorage.removeItem("oc-admin-sidebar-collapsed");
  });

  it("opens the command menu with Ctrl K and goes to the chosen tab", () => {
    renderShell("/admin/dashboard");
    act(() => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    });
    const box = screen.getByRole("combobox", { name: "Go to a tab or run an action" });
    fireEvent.change(box, { target: { value: "invo" } });
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent("Invoices");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(box).toHaveAttribute("aria-activedescendant", options[0].id);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(where()).toBe("?tab=invoices");
  });

  it("moves through the results with the arrow keys and wraps", () => {
    renderShell("/admin/dashboard");
    fireEvent.click(screen.getAllByRole("button", { name: /Search/ })[0]);
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "theme" } });
    const only = screen.getAllByRole("option");
    expect(only).toHaveLength(1);
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(only[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("Nothing matches “zzz”.")).toBeInTheDocument();
    expect(screen.getByText("0 results")).toBeInTheDocument();
    expect(box).toHaveAttribute("aria-expanded", "false");
    expect(box).not.toHaveAttribute("aria-controls");
  });

  it("signs out from the command menu", () => {
    const onSignOut = vi.fn();
    renderShell("/admin/dashboard", { onSignOut });
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "sign" } });
    fireEvent.click(screen.getByRole("option", { name: /Sign out/ }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("lists every group in the phone's More sheet and closes it on a pick", () => {
    renderShell("/admin/dashboard");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("dialog", { name: "Everything" });
    expect(
      within(sheet)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Today", "Clients and money", "Site", "About page", "Me", "System"]);
    fireEvent.click(within(sheet).getByRole("link", { name: /Finance/ }));
    expect(where()).toBe("?tab=finance");
    expect(sheet).not.toHaveAttribute("open");
  });
});
