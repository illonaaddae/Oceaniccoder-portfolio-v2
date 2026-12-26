import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LinkItem } from "@/redesign/links/model";
import { ItemDrawer } from "./ItemDrawer";

const LINK_ERROR = "Use a link that starts with https://, mailto: or /";

function setup(item: LinkItem | null = null) {
  const onSave = vi.fn();
  const onClose = vi.fn();
  render(
    <ItemDrawer
      open
      item={item}
      theme="light"
      takenIds={new Set(["instagram", "tiktok"])}
      onSave={onSave}
      onClose={onClose}
    />,
  );
  const dialog = screen.getByRole("dialog");
  return { onSave, onClose, dialog, user: userEvent };
}

const doneButton = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: "Done" });

describe("ItemDrawer", () => {
  it("shows the link rule and holds Save for a javascript: link", async () => {
    const { dialog, user, onSave } = setup();
    await user.type(within(dialog).getByLabelText(/^Title/), "Bad");
    await user.type(within(dialog).getByRole("textbox", { name: "Link" }), "javascript:x");
    expect(within(dialog).getByText(LINK_ERROR)).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Link" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(doneButton(dialog)).toHaveAttribute("aria-disabled", "true");
    await user.click(doneButton(dialog));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("takes an https link and saves the item with a fresh id", async () => {
    const { dialog, user, onSave } = setup();
    await user.type(within(dialog).getByLabelText(/^Title/), "TikTok");
    await user.type(
      within(dialog).getByRole("textbox", { name: "Link" }),
      "https://www.tiktok.com/@illonaaddae",
    );
    expect(within(dialog).queryByText(LINK_ERROR)).not.toBeInTheDocument();
    expect(doneButton(dialog)).not.toHaveAttribute("aria-disabled");
    await user.click(doneButton(dialog));
    expect(onSave).toHaveBeenCalledWith({
      id: "tiktok-2",
      title: "TikTok",
      url: "https://www.tiktok.com/@illonaaddae",
      subtitle: "",
      icon: "tiktok",
      size: "full",
      visible: true,
    });
  });

  it("uses the dashboard's select for the icon, never a native one", () => {
    const { dialog } = setup();
    expect(within(dialog).getByRole("combobox", { name: /Icon/ })).toBeInTheDocument();
    expect(document.querySelector("select")).toBeNull();
  });

  it("offers Spotify and Apple Music", async () => {
    const { dialog, user } = setup();
    await user.click(within(dialog).getByRole("combobox", { name: /Icon/ }));
    expect(screen.getByRole("option", { name: "Spotify" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Apple Music" })).toBeInTheDocument();
  });

  it.each([
    ["https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd", "Spotify"],
    ["https://music.apple.com/gh/playlist/focus/pl.u-abc", "Apple Music"],
    ["https://www.instagram.com/illonaaddae/", "Instagram"],
    ["https://twitter.com/illonaaddae", "X"],
    ["mailto:hello@oceaniccoder.dev", "Email"],
  ])("picks the icon for %s", async (url, icon) => {
    const { dialog, user } = setup();
    user.paste(within(dialog).getByRole("textbox", { name: "Link" }), url);
    expect(within(dialog).getByRole("combobox", { name: /Icon/ })).toHaveTextContent(icon);
  });

  it("refuses a picture link that isn't https", async () => {
    const item: LinkItem = {
      id: "desk",
      title: "Desk",
      url: "https://x.com/desk",
      subtitle: "",
      size: "half",
      visible: true,
    };
    const { dialog, user, onSave } = setup(item);
    await user.type(within(dialog).getByLabelText(/Or paste a link/), "http://x.com/p.png");
    expect(within(dialog).getByText("Use a picture link that starts with https://")).toBeVisible();
    await user.click(doneButton(dialog));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("keeps an edited item's id and caps the fields", async () => {
    const item: LinkItem = {
      id: "instagram",
      title: "Instagram",
      url: "https://www.instagram.com/illonaaddae/",
      subtitle: "@illonaaddae",
      icon: "instagram",
      size: "full",
      visible: true,
    };
    const { dialog, user, onSave } = setup(item);
    expect(within(dialog).getByLabelText(/^Title/)).toHaveAttribute("maxLength", "80");
    expect(within(dialog).getByLabelText(/^Subtitle/)).toHaveAttribute("maxLength", "120");
    await user.click(within(dialog).getByRole("button", { name: "Half" }));
    await user.click(within(dialog).getByRole("switch", { name: "Visible" }));
    await user.click(doneButton(dialog));
    expect(onSave).toHaveBeenCalledWith({ ...item, size: "half", visible: false });
  });

  it("leaves the icon automatic until she picks one", async () => {
    const { dialog, user, onSave } = setup();
    const icon = within(dialog).getByRole("combobox", { name: /Icon/ });
    expect(icon).toHaveTextContent("Automatic");
    await user.type(within(dialog).getByLabelText(/^Title/), "Shop");
    await user.type(within(dialog).getByRole("textbox", { name: "Link" }), "https://shop.example");
    expect(icon).toHaveTextContent("Automatic");
    await user.click(doneButton(dialog));
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("icon");
  });
});
