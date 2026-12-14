import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Certification } from "@/types";
import { CertificationsTab } from "./CertificationsTab";

const cert = (over: Partial<Certification>): Certification =>
  ({ $id: over.title, issuer: "I", platform: "P", date: "2025", ...over }) as Certification;

const CERTS = [
  cert({
    title: "Learn Linux",
    issuer: "Boot.dev",
    platform: "Boot.dev",
    date: "September 2026",
    certificationType: "Course Completion",
    skills: ["Bash"],
  }),
  cert({
    title: "Intermediate Python",
    issuer: "DataCamp",
    platform: "DataCamp",
    date: "July 2026",
    certificationType: "Course Completion",
    skills: ["Python"],
  }),
  cert({
    title: "AWS Cloud Practitioner",
    issuer: "Amazon Web Services",
    platform: "AWS",
    date: "2025",
    certificationType: "Cloud Certification",
  }),
];

const renderTab = (props: Partial<React.ComponentProps<typeof CertificationsTab>> = {}) =>
  render(
    <CertificationsTab
      theme="light"
      loading={false}
      filteredCertifications={CERTS}
      onEdit={vi.fn()}
      {...props}
    />,
  );

const rowTitles = () =>
  within(screen.getByRole("list", { name: "Certifications" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent?.split(",")[0]);

describe("CertificationsTab", () => {
  it("counts certificates and platforms", () => {
    renderTab();
    expect(screen.getByText("3 certificates from 3 platforms")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Platforms" })).toHaveTextContent("3");
  });

  it("filters by type with pills", async () => {
    renderTab();
    const pills = screen.getByRole("group", { name: "Show certificates" });
    await userEvent.click(within(pills).getByRole("button", { name: /^Cloud Certification/ }));
    expect(rowTitles()).toEqual(["AWS Cloud Practitioner"]);
  });

  it("searches skills, and offers to clear when nothing matches", async () => {
    renderTab();
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search certifications" }),
      "python",
    );
    expect(rowTitles()).toEqual(["Intermediate Python"]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search certifications" }), "zzz");
    expect(screen.getByText("No certifications match")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(rowTitles()).toHaveLength(3);
  });

  it("sorts by when it was earned, newest first, a bare year after its months", async () => {
    renderTab({ filteredCertifications: [CERTS[2], CERTS[1], CERTS[0]] });
    await userEvent.click(screen.getByRole("button", { name: /^Earned/ }));
    expect(rowTitles()).toEqual(["Learn Linux", "Intermediate Python", "AWS Cloud Practitioner"]);
    await userEvent.click(screen.getByRole("button", { name: /^Earned/ }));
    expect(rowTitles()).toEqual(["AWS Cloud Practitioner", "Intermediate Python", "Learn Linux"]);
  });

  it("opens a certificate in the drawer, and only reads on the public dashboard", async () => {
    const onEdit = vi.fn();
    const { unmount } = renderTab({ onEdit });
    await userEvent.click(screen.getByRole("button", { name: /^Learn Linux/ }));
    expect(onEdit).toHaveBeenCalledWith(CERTS[0]);
    unmount();
    renderTab({ isReadOnly: true });
    expect(screen.queryByRole("button", { name: /^Learn Linux/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /New certification/ })).toBeNull();
  });
});
