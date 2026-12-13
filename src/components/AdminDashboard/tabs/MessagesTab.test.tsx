import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Message } from "@/types";
import { MessagesTab } from "./MessagesTab";

vi.mock("@/services/api/adminHeaders", () => ({
  adminHeaders: async () => ({ "Content-Type": "application/json" }),
}));

const MESSAGES: Message[] = [
  {
    $id: "m1",
    name: "Ama Mensah",
    email: "ama@example.com",
    subject: "A website for my bakery",
    message: "Hello,\nI'd like a site for my bakery.",
    status: "new",
    $createdAt: "2026-12-10T10:00:00Z",
  },
  {
    $id: "m2",
    name: "Kofi Boateng",
    email: "kofi@example.com",
    subject: "Speaking invite",
    message: "Would you speak at our meetup?",
    status: "read",
    $createdAt: "2026-12-08T10:00:00Z",
  },
  {
    $id: "m3",
    name: "Efua Owusu",
    email: "efua@example.com",
    subject: "Thanks",
    message: "Thanks for the help.",
    status: "replied",
    $createdAt: "2026-12-01T10:00:00Z",
  },
];

const renderTab = (props: Partial<React.ComponentProps<typeof MessagesTab>> = {}) => {
  const onStatusChange = vi.fn();
  const deleteMessage = vi.fn().mockResolvedValue(undefined);
  render(
    <MessagesTab
      theme="light"
      loading={false}
      filteredMessages={MESSAGES}
      onStatusChange={onStatusChange}
      deleteMessage={deleteMessage}
      {...props}
    />,
  );
  return { onStatusChange, deleteMessage };
};

const rowNames = () =>
  within(screen.getByRole("list", { name: "Messages" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.textContent);

describe("MessagesTab", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("counts what still needs a reply", () => {
    renderTab();
    expect(screen.getByText("2 waiting for a reply")).toBeInTheDocument();
    const pills = screen.getByRole("group", { name: "Show messages" });
    expect(within(pills).getByRole("button", { name: /^Needs reply/ })).toHaveTextContent(
      "Needs reply2",
    );
  });

  it("filters and searches", async () => {
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Replied/ }));
    expect(rowNames()).toEqual(["Efua Owusu"]);
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search messages" }), "meetup");
    expect(rowNames()).toEqual(["Kofi Boateng"]);
  });

  it("opening a new message marks it read without a toast", async () => {
    const { onStatusChange } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Ama Mensah/ }));
    expect(onStatusChange).toHaveBeenCalledWith("m1", "read", { quiet: true });
    const drawer = screen.getByRole("dialog", { name: "Ama Mensah" });
    expect(within(drawer).getByText(/I'd like a site for my bakery/)).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "ama@example.com" })).toHaveAttribute(
      "href",
      "mailto:ama@example.com",
    );
  });

  it("opening a read message changes nothing", async () => {
    const { onStatusChange } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Kofi Boateng/ }));
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it("asks for words before sending a reply", async () => {
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Kofi Boateng/ }));
    await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Write a reply first.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the reply, then marks it replied and closes", async () => {
    const { onStatusChange } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Kofi Boateng/ }));
    await userEvent.type(screen.getByLabelText("Your reply"), "Yes, gladly.");
    await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await waitFor(() => expect(onStatusChange).toHaveBeenCalledWith("m2", "replied"));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({
      to: "kofi@example.com",
      subject: "Re: Speaking invite",
      message: "Yes, gladly.",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the reply and says so when sending fails", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    const { onStatusChange } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Kofi Boateng/ }));
    await userEvent.type(screen.getByLabelText("Your reply"), "Yes, gladly.");
    await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't send the reply");
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Your reply")).toHaveValue("Yes, gladly.");
  });

  it("deletes from the drawer after asking", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { deleteMessage } = renderTab();
    await userEvent.click(screen.getByRole("button", { name: /^Efua Owusu/ }));
    await userEvent.click(screen.getByRole("button", { name: "Delete message" }));
    expect(deleteMessage).toHaveBeenCalledWith("m3");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("hides who wrote and what they said on the public dashboard", () => {
    renderTab({ isReadOnly: true });
    expect(screen.queryByText("Ama Mensah")).not.toBeInTheDocument();
    expect(screen.queryByText(/bakery/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Private message")).toHaveLength(3);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Messages" })).queryAllByRole("button"),
    ).toHaveLength(0);
  });
});
