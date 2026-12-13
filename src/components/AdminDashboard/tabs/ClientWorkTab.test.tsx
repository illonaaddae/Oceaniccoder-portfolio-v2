import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const getInvoices = vi.fn();
vi.mock("@/services/api/inquiries", () => ({
  getInquiries: vi.fn(async () => [inquiry]),
  updateInquiry: vi.fn(async () => ({})),
  deleteInquiry: vi.fn(async () => ({})),
}));
vi.mock("@/services/api/invoices", () => ({ getInvoices: () => getInvoices() }));
vi.mock("@/services/api/adminHeaders", () => ({ adminHeaders: async () => ({}) }));

// Cancelled unless a test says otherwise.
const { confirmFn } = vi.hoisted(() => ({ confirmFn: vi.fn(async () => false as boolean) }));
vi.mock("../ConfirmContext", async (orig) => ({
  ...(await orig<object>()),
  useConfirm: () => confirmFn,
}));

import ClientWorkTab from "./ClientWorkTab";
import { DashContext, type DashActions } from "../shell/DashContext";
import { updateInquiry } from "@/services/api/inquiries";

/** Renders the tab with the dashboard's toast and refresh spied on. */
function renderWithDash() {
  const dash: DashActions = {
    toast: { success: vi.fn(), error: vi.fn() },
    refreshWaiting: vi.fn(),
  };
  render(
    <DashContext.Provider value={dash}>
      <ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />
    </DashContext.Provider>,
  );
  return dash;
}

const inquiry = {
  $id: "inq1",
  $createdAt: "2026-10-10T00:00:00Z",
  name: "Ama Owusu",
  email: "ama@example.com",
  phone: "0241234567",
  projectType: "Online store",
  status: "quoted",
  timeline: "1 month",
  budget: "GHS 9,000",
  description: "A store",
};

/** Opens Ama's brief in the side drawer. */
async function openBrief() {
  await userEvent.click(await screen.findByRole("button", { name: /Ama Owusu/ }));
  return screen.findByRole("dialog", { name: "Ama Owusu" });
}

beforeEach(() => {
  confirmFn.mockReset();
  confirmFn.mockResolvedValue(false);
  getInvoices.mockResolvedValue([]);
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
});

describe("ClientWorkTab", () => {
  it("links the form and the share line to the site's project brief", async () => {
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    expect(await screen.findByRole("link", { name: /view form/i })).toHaveAttribute(
      "href",
      "/brief",
    );
    expect(screen.getByText("oceaniccoder.dev/brief")).toBeInTheDocument();
  });

  it("offers Create quote as the action, with no Generate Invoice", async () => {
    const onCreateQuote = vi.fn();
    render(<ClientWorkTab theme="dark" onCreateQuote={onCreateQuote} />);
    await openBrief();
    await userEvent.click(screen.getByRole("button", { name: /create quote/i }));
    expect(onCreateQuote).toHaveBeenCalledWith(expect.objectContaining({ $id: "inq1" }));
    expect(screen.queryByText(/generate invoice/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/new invoice/i)).not.toBeInTheDocument();
  });

  it("keeps Edit & Resend for an inquiry that already has an invoice", async () => {
    getInvoices.mockResolvedValue([
      { $id: "i1", inquiryId: "inq1", invoiceNumber: "INV-2026-0001", status: "sent" },
    ]);
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    await openBrief();
    expect(await screen.findByText("INV-2026-0001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /edit & resend/i })).toBeInTheDocument();
  });

  it("skips an archived invoice when showing an inquiry's latest invoice", async () => {
    getInvoices.mockResolvedValue([
      {
        $id: "i2",
        inquiryId: "inq1",
        invoiceNumber: "INV-2026-0002",
        status: "sent",
        archivedAt: "2026-10-11T00:00:00Z",
      },
      { $id: "i1", inquiryId: "inq1", invoiceNumber: "INV-2026-0001", status: "sent" },
    ]);
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    await openBrief();
    expect(await screen.findByText("INV-2026-0001")).toBeInTheDocument();
    expect(screen.queryByText("INV-2026-0002")).toBeNull();
  });

  it("emails the client when an inquiry is marked won, after asking", async () => {
    confirmFn.mockResolvedValueOnce(true);
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const drawer = await openBrief();
    await userEvent.click(within(drawer).getByRole("button", { name: /^Won, mark as won/ }));
    expect(confirmFn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Mark Ama Owusu's brief as won?" }),
    );
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/send-inquiry-status"),
        expect.objectContaining({ body: expect.stringContaining('"status":"won"') }),
      ),
    );
  });

  it("lists each brief as a row and opens its details in a side drawer", async () => {
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const row = await screen.findByRole("button", { name: /Ama Owusu/ });
    expect(row).toHaveTextContent("Online store");
    expect(row).toHaveTextContent("Quoted");
    const drawer = await openBrief();
    expect(drawer).toHaveAttribute("aria-modal", "true");
    expect(drawer).toHaveTextContent("A store");
    expect(drawer).toHaveTextContent("Brief received 10 Oct 2026");
    expect(screen.getByRole("link", { name: /ama@example.com/ })).toHaveAttribute(
      "href",
      "mailto:ama@example.com",
    );
  });

  it("closes the drawer with Escape and the Close button, and returns focus to the row", async () => {
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const row = await screen.findByRole("button", { name: /Ama Owusu/ });
    await openBrief();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(row).toHaveFocus();
    await openBrief();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("filters by status", async () => {
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const filters = await screen.findByRole("group", { name: "Show briefs" });
    expect(within(filters).getByRole("button", { name: /All/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(within(filters).getByRole("button", { name: /Quoted/ }));
    expect(screen.getByRole("button", { name: /Ama Owusu/ })).toBeInTheDocument();
  });

  it("says when the briefs couldn't load and tries again", async () => {
    const { getInquiries } = await import("@/services/api/inquiries");
    vi.mocked(getInquiries).mockRejectedValueOnce(new Error("down"));
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the briefs");
    await userEvent.click(within(alert).getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("button", { name: /Ama Owusu/ })).toBeInTheDocument();
  });

  it("shows a failed status email inside the open drawer, where it can be heard", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: "smtp" }) });
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    confirmFn.mockResolvedValueOnce(true);
    const drawer = await openBrief();
    await userEvent.click(within(drawer).getByRole("button", { name: /^Won, mark as won/ }));
    const alert = await within(drawer).findByRole("alert");
    expect(alert).toHaveTextContent("They have NOT been told.");
  });

  it("shows progress as steps: done, where it is now, and still to come", async () => {
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const drawer = await openBrief();
    const steps = within(within(drawer).getByRole("list", { name: "Progress" })).getAllByRole(
      "button",
    );
    expect(steps.map((b) => b.getAttribute("aria-current"))).toEqual([null, null, "step", null]);
    expect(steps[0]).toHaveAccessibleName(/^New, done/);
    expect(steps[2]).toHaveAccessibleName(/^Quoted, where it is now/);
  });

  it("changes nothing when she cancels, and sends nothing", async () => {
    render(<ClientWorkTab theme="dark" onCreateQuote={vi.fn()} />);
    const drawer = await openBrief();
    await userEvent.click(within(drawer).getByRole("button", { name: /^Decline/ }));
    expect(confirmFn).toHaveBeenCalledWith(expect.objectContaining({ variant: "danger" }));
    expect(global.fetch).not.toHaveBeenCalled();
    expect(within(drawer).getByRole("button", { name: /^Quoted/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
  });

  it("says so with a toast after a change, and recounts what's waiting", async () => {
    confirmFn.mockResolvedValueOnce(true);
    const dash = renderWithDash();
    const drawer = await openBrief();
    await userEvent.click(within(drawer).getByRole("button", { name: /^Won, mark as won/ }));
    await waitFor(() =>
      expect(dash.toast.success).toHaveBeenCalledWith("Marked won. Ama Owusu was emailed."),
    );
    expect(dash.refreshWaiting).toHaveBeenCalled();
  });

  it("puts the status back and says so when the save fails", async () => {
    confirmFn.mockResolvedValueOnce(true);
    vi.mocked(updateInquiry).mockRejectedValueOnce(new Error("offline"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const dash = renderWithDash();
    const drawer = await openBrief();
    await userEvent.click(within(drawer).getByRole("button", { name: /^Won, mark as won/ }));
    await waitFor(() => expect(dash.toast.error).toHaveBeenCalled());
    expect(dash.toast.success).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(within(drawer).getByRole("button", { name: /^Quoted/ })).toHaveAttribute(
      "aria-current",
      "step",
    );
  });
});
