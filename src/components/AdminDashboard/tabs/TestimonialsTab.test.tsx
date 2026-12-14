import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Testimonial } from "@/types";
import { TestimonialsTab } from "./TestimonialsTab";
import { TestimonialFormModal } from "../modals/TestimonialFormModal";

const getRequests = vi.fn();
const sendRequest = vi.fn();
vi.mock("@/services/api/testimonialRequests", () => ({
  getTestimonialRequests: () => getRequests(),
  sendTestimonialRequest: (input: unknown) => sendRequest(input),
}));

vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label }: { label: string }) => <div data-testid="image-upload">{label}</div>,
}));

const T: Testimonial[] = [
  {
    $id: "t1",
    name: "Ama Mensah",
    role: "Founder",
    company: "Bake House",
    content: "Illona built our site fast.",
    rating: 5,
    featured: true,
  },
  {
    $id: "t2",
    name: "Kofi Boateng",
    role: "Mentee",
    content: "Her reviews made me better.",
    rating: 4,
    approved: false,
  },
];

const names = () =>
  within(screen.getByRole("list", { name: "Testimonials" }))
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".cw-name")?.firstChild?.textContent);

beforeEach(() => {
  getRequests.mockReset().mockResolvedValue({ requests: [], sending: true });
  sendRequest.mockReset();
});

describe("TestimonialsTab", () => {
  it("leads with what waits for approval and counts plainly", () => {
    render(<TestimonialsTab theme="light" loading={false} testimonials={T} onEdit={vi.fn()} />);
    expect(screen.getByText("1 waiting for your approval")).toBeInTheDocument();
    expect(screen.getByText("4.5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ama Mensah, featured/ })).toHaveTextContent(
      "Founder at Bake House",
    );
  });

  it("filters waiting ones and searches", async () => {
    render(<TestimonialsTab theme="light" loading={false} testimonials={T} onEdit={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /^Waiting/ }));
    expect(names()).toEqual(["Kofi Boateng"]);
    await userEvent.click(screen.getByRole("button", { name: /^All/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search testimonials" }), "fast");
    expect(names()).toEqual(["Ama Mensah"]);
  });

  it("opens a testimonial to edit", async () => {
    const onEdit = vi.fn();
    render(<TestimonialsTab theme="light" loading={false} testimonials={T} onEdit={onEdit} />);
    await userEvent.click(screen.getByRole("button", { name: /^Kofi Boateng/ }));
    expect(onEdit).toHaveBeenCalledWith(T[1]);
  });

  it("only reads on the public dashboard", () => {
    render(<TestimonialsTab theme="light" loading={false} testimonials={T} isReadOnly />);
    const list = screen.getByRole("list", { name: "Testimonials" });
    expect(within(list).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /New testimonial/ })).not.toBeInTheDocument();
  });
});

describe("TestimonialFormModal", () => {
  const renderForm = (props: Partial<React.ComponentProps<typeof TestimonialFormModal>> = {}) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <TestimonialFormModal
        isOpen
        onClose={onClose}
        onSubmit={onSubmit}
        theme="light"
        editingTestimonial={T[1]}
        onApprove={vi.fn().mockResolvedValue(undefined)}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        {...props}
      />,
    );
    return { onSubmit, onClose };
  };

  it("labels every field and saves the rating picked", async () => {
    const { onSubmit, onClose } = renderForm();
    expect(screen.getByLabelText("Name")).toHaveValue("Kofi Boateng");
    expect(screen.getByLabelText("Role")).toHaveValue("Mentee");
    expect(screen.getByLabelText("Testimonial")).toHaveValue("Her reviews made me better.");
    expect(screen.getByRole("radio", { name: "4 stars" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ rating: 5 }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("keeps the drawer open when saving fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("down"));
    const { onClose } = renderForm({ onSubmit });
    await userEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("approves a waiting testimonial", async () => {
    const onApprove = vi.fn().mockResolvedValue(undefined);
    const { onClose } = renderForm({ onApprove });
    await userEvent.click(screen.getByRole("button", { name: "Approve and publish" }));
    expect(onApprove).toHaveBeenCalledWith("t2");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("offers no approval once published", () => {
    renderForm({ editingTestimonial: T[0] });
    expect(screen.queryByRole("button", { name: "Approve and publish" })).not.toBeInTheDocument();
  });

  it("deletes after asking", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onDelete = vi.fn().mockResolvedValue(undefined);
    renderForm({ onDelete });
    await userEvent.click(screen.getByRole("button", { name: "Delete testimonial" }));
    expect(onDelete).toHaveBeenCalledWith("t2");
  });
});

describe("Requesting a testimonial", () => {
  const renderTab = (props: Partial<React.ComponentProps<typeof TestimonialsTab>> = {}) =>
    render(
      <TestimonialsTab
        theme="light"
        loading={false}
        testimonials={T}
        onEdit={vi.fn()}
        onShowForm={vi.fn()}
        {...props}
      />,
    );

  it("emails the request and lists it as asked", async () => {
    sendRequest.mockResolvedValue({
      id: "r1",
      name: "Yaw Asante",
      email: "yaw@example.com",
      sentAt: "2026-12-13T10:00:00Z",
      status: "sent",
    });
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Request a testimonial" }));
    const drawer = await screen.findByRole("dialog", { name: "Request a testimonial" });
    await userEvent.type(within(drawer).getByLabelText("Name"), " Yaw Asante ");
    await userEvent.type(within(drawer).getByLabelText("Email"), "yaw@example.com");
    await userEvent.click(within(drawer).getByRole("button", { name: "Send request" }));

    await waitFor(() =>
      expect(sendRequest).toHaveBeenCalledWith({ name: "Yaw Asante", email: "yaw@example.com" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const list = screen.getByRole("list", { name: "Testimonial requests" });
    expect(within(list).getByText("Yaw Asante")).toBeInTheDocument();
    expect(within(list).getByText("Asked")).toBeInTheDocument();
  });

  it("checks the name and email before sending", async () => {
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Request a testimonial" }));
    const drawer = await screen.findByRole("dialog", { name: "Request a testimonial" });
    await userEvent.type(within(drawer).getByLabelText("Email"), "not-an-email");
    await userEvent.click(within(drawer).getByRole("button", { name: "Send request" }));
    expect(within(drawer).getByText("Add their name.")).toBeInTheDocument();
    expect(within(drawer).getByLabelText("Name")).toHaveFocus();
    expect(within(drawer).getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("keeps the drawer open with the server's reason when sending fails", async () => {
    sendRequest.mockRejectedValue(
      new Error("You've sent today's 10 requests. Try again tomorrow."),
    );
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Request a testimonial" }));
    const drawer = await screen.findByRole("dialog", { name: "Request a testimonial" });
    await userEvent.type(within(drawer).getByLabelText("Name"), "Yaw");
    await userEvent.type(within(drawer).getByLabelText("Email"), "yaw@example.com");
    await userEvent.click(within(drawer).getByRole("button", { name: "Send request" }));
    expect(await within(drawer).findByRole("alert")).toHaveTextContent("today's 10 requests");
    expect(within(drawer).getByLabelText("Name")).toHaveValue("Yaw");
  });

  it("opens the testimonial that answered a request", async () => {
    getRequests.mockResolvedValue({
      sending: true,
      requests: [
        {
          id: "r2",
          name: "Kofi Boateng",
          email: "kofi@example.com",
          sentAt: "2026-12-01T10:00:00Z",
          status: "received",
          testimonialId: "t2",
        },
      ],
    });
    const onEdit = vi.fn();
    renderTab({ onEdit });
    const list = await screen.findByRole("list", { name: "Testimonial requests" });
    await userEvent.click(within(list).getByRole("button", { name: /Kofi Boateng/ }));
    expect(onEdit).toHaveBeenCalledWith(T[1]);
    expect(screen.getByText("Everyone you asked has answered")).toBeInTheDocument();
  });

  it("never loads or offers requests on the read-only dashboard", () => {
    renderTab({ isReadOnly: true });
    expect(screen.queryByRole("button", { name: "Request a testimonial" })).not.toBeInTheDocument();
    expect(getRequests).not.toHaveBeenCalled();
  });
});
