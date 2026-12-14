import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CustomSelect } from "./CustomSelect";

const OPTIONS = [
  { value: "all", label: "All sources" },
  { value: "quotes", label: "Quote stages" },
];

describe("CustomSelect", () => {
  it("is named by its visible label plus the selected value when given labelId", () => {
    render(
      <>
        <span id="src-label">Source</span>
        <CustomSelect
          value="all"
          onChange={() => {}}
          options={OPTIONS}
          theme="light"
          labelId="src-label"
        />
      </>,
    );
    expect(screen.getByRole("combobox")).toHaveAccessibleName("Source All sources");
  });

  it("keeps ariaLabel as the name when no labelId is given", () => {
    render(
      <CustomSelect
        value="all"
        onChange={() => {}}
        options={OPTIONS}
        theme="light"
        ariaLabel="Filter by source"
      />,
    );
    expect(screen.getByRole("combobox")).toHaveAccessibleName("Filter by source");
  });

  it("names the open list by the visible label and commits the picked option", async () => {
    const onChange = vi.fn();
    render(
      <>
        <span id="src-label">Source</span>
        <CustomSelect
          value="all"
          onChange={onChange}
          options={OPTIONS}
          theme="dark"
          labelId="src-label"
        />
      </>,
    );
    await userEvent.click(screen.getByRole("combobox"));
    expect(screen.getByRole("listbox")).toHaveAccessibleName("Source");
    await userEvent.click(screen.getByRole("option", { name: "Quote stages" }));
    expect(onChange).toHaveBeenCalledWith("quotes");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("marks the compact size for the filter bars, and carries its own theme", () => {
    const { rerender, container } = render(
      <CustomSelect value="all" onChange={() => {}} options={OPTIONS} theme="light" size="sm" />,
    );
    const root = container.firstElementChild!;
    expect(root).toHaveAttribute("data-size", "sm");
    expect(root).toHaveAttribute("data-mode", "light");
    rerender(<CustomSelect value="all" onChange={() => {}} options={OPTIONS} theme="dark" />);
    expect(root).toHaveAttribute("data-size", "md");
    expect(root).toHaveAttribute("data-mode", "dark");
  });

  it("adds the filter box by itself for long lists, and not for short ones", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }));
    const { rerender } = render(
      <CustomSelect value="v0" onChange={() => {}} options={many} theme="light" ariaLabel="Pick" />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    expect(screen.getByRole("combobox", { name: "Filter the list" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    rerender(
      <CustomSelect
        value="all"
        onChange={() => {}}
        options={OPTIONS}
        theme="light"
        ariaLabel="Pick"
      />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    expect(screen.queryByRole("combobox", { name: "Filter the list" })).toBeNull();
  });

  it("points aria-activedescendant at the option the arrows highlight", async () => {
    render(
      <CustomSelect
        value="all"
        onChange={() => {}}
        options={OPTIONS}
        theme="light"
        ariaLabel="Source"
      />,
    );
    const box = screen.getByRole("combobox");
    box.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(box).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
    const active = () => document.getElementById(box.getAttribute("aria-activedescendant")!);
    expect(active()).toHaveTextContent("All sources");
    await userEvent.keyboard("{ArrowDown}");
    expect(active()).toHaveTextContent("Quote stages");
  });

  it("closes when focus tabs away, so the panel can't cover the next field", async () => {
    render(
      <>
        <CustomSelect
          value="all"
          onChange={() => {}}
          options={OPTIONS}
          theme="light"
          ariaLabel="Source"
        />
        <button type="button">Next field</button>
      </>,
    );
    await userEvent.click(screen.getByRole("combobox"));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Next field" })).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("stays open when the pointer lands on a group header", async () => {
    render(
      <CustomSelect
        value="a"
        onChange={() => {}}
        groups={[{ group: "Letters", options: [{ value: "a", label: "A" }] }]}
        theme="light"
        ariaLabel="Pick"
      />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(screen.getByText("Letters"));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("puts each group's options in a role=group named by its heading", async () => {
    render(
      <CustomSelect
        value="a"
        onChange={() => {}}
        groups={[
          { group: "Letters", options: [{ value: "a", label: "A" }] },
          { group: "Numbers", options: [{ value: "1", label: "One" }] },
        ]}
        theme="dark"
        ariaLabel="Pick"
      />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    const numbers = screen.getByRole("group", { name: "Numbers" });
    expect(within(numbers).getByRole("option", { name: "One" })).toBeInTheDocument();
    expect(within(screen.getByRole("listbox")).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("returns focus to the trigger after picking from the search box", async () => {
    const onChange = vi.fn();
    render(
      <CustomSelect
        value="all"
        onChange={onChange}
        options={OPTIONS}
        theme="light"
        ariaLabel="Source"
        searchable
      />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    const search = await screen.findByRole("combobox", { name: "Filter the list" });
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "quote{Enter}");
    expect(onChange).toHaveBeenCalledWith("quotes");
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("commits the highlighted option on Space and jumps with Home/End", async () => {
    const onChange = vi.fn();
    const three = [...OPTIONS, { value: "oneoff", label: "One-off" }];
    render(
      <CustomSelect
        value="all"
        onChange={onChange}
        options={three}
        theme="light"
        ariaLabel="Source"
      />,
    );
    const box = screen.getByRole("combobox");
    box.focus();
    await userEvent.keyboard("{ArrowDown}{End}");
    expect(document.getElementById(box.getAttribute("aria-activedescendant")!)).toHaveTextContent(
      "One-off",
    );
    await userEvent.keyboard("{Home}");
    expect(document.getElementById(box.getAttribute("aria-activedescendant")!)).toHaveTextContent(
      "All sources",
    );
    await userEvent.keyboard("{ArrowDown} ");
    expect(onChange).toHaveBeenCalledWith("quotes");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("stops Escape at the dropdown so an enclosing modal stays open", async () => {
    const modalClose = vi.fn();
    const onDocKey = (e: KeyboardEvent) => e.key === "Escape" && modalClose();
    document.addEventListener("keydown", onDocKey);
    try {
      render(
        <CustomSelect
          value="all"
          onChange={() => {}}
          options={OPTIONS}
          theme="light"
          ariaLabel="Source"
        />,
      );
      await userEvent.click(screen.getByRole("combobox"));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(modalClose).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", onDocKey);
    }
  });

  it("leaves Home/End to the text cursor in the search box", async () => {
    const four = [
      { value: "oneoff", label: "One-off" },
      { value: "quotes", label: "Quote stages" },
      { value: "paid", label: "Quote paid" },
      { value: "all", label: "All sources" },
    ];
    render(
      <CustomSelect
        value="all"
        onChange={() => {}}
        options={four}
        theme="light"
        ariaLabel="Source"
        searchable
      />,
    );
    const box = screen.getByRole("combobox");
    await userEvent.click(box);
    const search = await screen.findByRole<HTMLInputElement>("combobox", {
      name: "Filter the list",
    });
    await waitFor(() => expect(search).toHaveFocus());
    // "o" matches all four; move the highlight off both ends, so a Home/End
    // jump would show.
    await userEvent.type(search, "o{ArrowUp}{ArrowUp}");
    // With a filter box, the box owns the active option; the trigger lets go.
    expect(box).not.toHaveAttribute("aria-activedescendant");
    const highlighted = () =>
      document.getElementById(search.getAttribute("aria-activedescendant")!);
    expect(highlighted()).toHaveTextContent("Quote stages");
    await userEvent.keyboard("{Home}");
    expect(search.selectionStart).toBe(0);
    expect(highlighted()).toHaveTextContent("Quote stages");
    await userEvent.keyboard("{End}");
    expect(search.selectionStart).toBe(1);
    expect(highlighted()).toHaveTextContent("Quote stages");
  });

  it("makes the filter box the combobox and says how many options match", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }));
    render(
      <CustomSelect value="v0" onChange={() => {}} options={many} theme="light" ariaLabel="Pick" />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    const search = await screen.findByRole("combobox", { name: "Filter the list" });
    expect(search).toHaveAttribute("aria-expanded", "true");
    expect(search).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "1");
    // Option 1, 10, 11, 12, 13.
    expect(screen.getByRole("status")).toHaveTextContent("5 results");
    await userEvent.type(search, "9");
    expect(screen.getByRole("status")).toHaveTextContent("No matches");
  });

  it("picks on click, the event screen readers and voice control send", async () => {
    const onChange = vi.fn();
    render(
      <CustomSelect
        value="all"
        onChange={onChange}
        options={OPTIONS}
        theme="light"
        ariaLabel="Source"
      />,
    );
    await userEvent.click(screen.getByRole("combobox"));
    // A bare click with no mousedown first, as assistive tech sends it.
    screen.getByRole("option", { name: "Quote stages" }).click();
    expect(onChange).toHaveBeenCalledWith("quotes");
  });

  it("jumps to an option by its first letter, and opens on ArrowUp", async () => {
    const three = [
      { value: "all", label: "All sources" },
      { value: "quotes", label: "Quote stages" },
      { value: "oneoff", label: "One-off" },
    ];
    render(
      <CustomSelect
        value="all"
        onChange={() => {}}
        options={three}
        theme="light"
        ariaLabel="Source"
      />,
    );
    const box = screen.getByRole("combobox");
    box.focus();
    const active = () => document.getElementById(box.getAttribute("aria-activedescendant")!);
    await userEvent.keyboard("o");
    expect(box).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(active()).toHaveTextContent("One-off"));
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{ArrowUp}");
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(active()).toHaveTextContent("All sources");
  });

  describe("placement", () => {
    const at = (top: number) =>
      ({ top, bottom: top + 40, left: 0, right: 200, width: 200, height: 40 }) as ReturnType<
        Element["getBoundingClientRect"]
      >;
    const open = async (triggerTop: number) => {
      const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
      render(
        <CustomSelect
          value="all"
          onChange={() => {}}
          options={OPTIONS}
          theme="light"
          ariaLabel="Source"
        />,
      );
      const trigger = screen.getByRole("combobox");
      vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(at(triggerTop));
      await userEvent.click(trigger);
      height.mockRestore();
      return screen.getByRole("listbox").parentElement!;
    };

    it("opens upward near the bottom of the screen", async () => {
      expect(await open(window.innerHeight - 60)).toHaveAttribute("data-place", "above");
    });

    it("opens downward when there is room below", async () => {
      expect(await open(40)).not.toHaveAttribute("data-place");
    });
  });
});
