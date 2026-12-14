import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { NotificationBell } from "./NotificationBell";
import type { NotificationItem } from "../useNotifications";

const items: NotificationItem[] = [
  {
    id: "b1",
    type: "inquiry",
    label: "Kwame Asare",
    sublabel: "Online store",
    time: new Date().toISOString(),
    tab: "client-work",
  },
  {
    id: "m1",
    type: "message",
    label: "Esi Boateng",
    time: new Date().toISOString(),
    tab: "messages",
  },
];

const renderBell = (list = items) =>
  render(
    <MemoryRouter>
      <NotificationBell items={list} />
    </MemoryRouter>,
  );

describe("NotificationBell", () => {
  it("names the count and opens a list of links to each tab", async () => {
    renderBell();
    const bell = screen.getByRole("button", { name: "Notifications, 2 new" });
    expect(bell).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(bell);
    expect(bell).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "Notifications" })).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Brief\s*Kwame Asare\s*Online store/ }),
    ).toHaveAttribute("href", "/?tab=client-work");
    expect(screen.getByRole("link", { name: /Message\s*Esi Boateng/ })).toBeInTheDocument();
  });

  it("closes on Escape and gives focus back to the bell", async () => {
    renderBell();
    const bell = screen.getByRole("button", { name: /Notifications/ });
    await userEvent.click(bell);
    await userEvent.keyboard("{Escape}");
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(bell).toHaveFocus();
  });

  it("closes on a click outside", async () => {
    renderBell();
    const bell = screen.getByRole("button", { name: /Notifications/ });
    await userEvent.click(bell);
    await userEvent.click(document.body);
    expect(bell).toHaveAttribute("aria-expanded", "false");
  });

  it("closes when focus moves past it", async () => {
    render(
      <MemoryRouter>
        <NotificationBell items={items} />
        <button type="button">Next</button>
      </MemoryRouter>,
    );
    const bell = screen.getByRole("button", { name: /Notifications/ });
    await userEvent.click(bell);
    // Bell, two links, then out.
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
    expect(bell).toHaveAttribute("aria-expanded", "false");
  });

  it("says when nothing is waiting", async () => {
    renderBell([]);
    await userEvent.click(screen.getByRole("button", { name: "Notifications, none new" }));
    expect(screen.getByText(/Nothing waiting/)).toBeInTheDocument();
  });
});
