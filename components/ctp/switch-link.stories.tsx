import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { SwitchLink, SwitchStatus } from "@/components/ctp/switch-link";

const meta = { title: "CTP/SwitchLink", component: SwitchLink, args: { href: "#week-2", children: "Week 2" } } satisfies Meta<typeof SwitchLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Week 2 has less to show than Week 1, and the page keeps its height. */
export const LessToShow: Story = {
  render: function Weeks(args) {
    const [week, setWeek] = useState(1);
    return (
      <div id="main" className="grid content-start gap-4">
        {/* There's no other page to open here. */}
        <div onClick={(event) => event.preventDefault()}>
          <SwitchLink {...args} className="w-fit rounded-full border border-border px-3 py-1" onClick={() => setWeek(2)} />
        </div>
        <p className={week === 1 ? "h-96" : undefined}>What happened in Week {week}</p>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole("link", { name: "Week 2" });
    const main = canvasElement.querySelector<HTMLElement>("#main")!;
    const top = link.getBoundingClientRect().top;
    await userEvent.click(link);
    await expect(canvas.getByText("What happened in Week 2")).toBeVisible();
    await expect(Math.round(main.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(window.innerHeight - 1);
    await expect(link.getBoundingClientRect().top).toBe(top);
  },
};

/** Some pages make their links again for each choice. The focus goes to the same link, and what's shown now is read out. */
export const ReadOut: Story = {
  render: function Weeks() {
    const [week, setWeek] = useState(1);
    return (
      <div id="main" className="grid content-start gap-4">
        <nav key={week} aria-label="Week" className="flex gap-2" onClick={(event) => event.preventDefault()}>
          {[1, 2, 3].map((one) => (
            <SwitchLink key={one} href={`#week-${one}`} aria-current={one === week ? "page" : undefined} className="rounded-full border border-border px-3 py-1 aria-[current]:bg-accent aria-[current]:text-accent-foreground" onClick={() => setWeek(one)}>
              Week {one}
            </SwitchLink>
          ))}
        </nav>
        <p>What happened in Week {week}</p>
        <SwitchStatus />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status");
    await expect(status).toBeEmptyDOMElement();
    const before = canvas.getByRole("link", { name: "Week 2" });
    before.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(status).toHaveTextContent("Week 2 is shown."));
    const link = canvas.getByRole("link", { name: "Week 2" });
    await expect(link).not.toBe(before);
    await expect(link).toHaveFocus();
    await userEvent.click(canvas.getByRole("link", { name: "Week 3" }));
    await waitFor(() => expect(status).toHaveTextContent("Week 3 is shown."));
  },
};

/** Tuesday has no Week 5, so its page opens another one, and its link has another address by then. It's read out all the same. */
export const AnotherWeekThere: Story = {
  render: function Work() {
    const [section, setSection] = useState("Friday");
    const week = section === "Friday" ? 5 : 4;
    return (
      <div id="main" className="grid content-start gap-4" onClick={(event) => event.preventDefault()}>
        <nav aria-label="Section" className="flex gap-2">
          {["Friday", "Tuesday"].map((one) => {
            const href = `?section=${one}&week=${week}`;
            return <SwitchLink key={href} href={href} aria-current={one === section ? "page" : undefined} className="rounded-full border border-border px-3 py-1" onClick={() => setSection(one)}>{one}</SwitchLink>;
          })}
        </nav>
        <p>Week {week}</p>
        <SwitchStatus />
      </div>
    );
  },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: "Tuesday" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Section: Tuesday is shown."));
    await expect(canvas.getByRole("link", { name: "Tuesday" })).toHaveFocus();
  },
};

/** The number in a link can change before the page is here. It's still the link they used. */
export const AnotherCount: Story = {
  render: function People() {
    const [team, setTeam] = useState(true);
    return (
      <div id="main" className="grid content-start gap-4" onClick={(event) => event.preventDefault()}>
        <nav aria-label="Show" className="flex gap-2">
          <SwitchLink href="?show=all" aria-current={team ? "page" : undefined} className="rounded-full border border-border px-3 py-1">Everyone (8)</SwitchLink>
          <SwitchLink href="?show=no-team" aria-current={team ? undefined : "page"} className="rounded-full border border-border px-3 py-1" onClick={() => setTeam(false)}>No team yet ({team ? 2 : 1})</SwitchLink>
        </nav>
        <SwitchStatus />
      </div>
    );
  },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: "No team yet (2)" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("No team yet (2) is shown."));
    await expect(canvas.getByRole("link", { name: "No team yet (1)" })).toHaveFocus();
  },
};

/** A link that isn't a switch, like the next page of a list, starts with its own height again. */
export const AnotherList: Story = {
  render: function List() {
    const [open, setOpen] = useState("Sent");
    const [page, setPage] = useState(1);
    return (
      <div id="main" className="grid content-start gap-4" onClick={(event) => event.preventDefault()}>
        <nav aria-label="Status" className="flex gap-2">
          {["Sent", "Accepted"].map((one) => (
            <SwitchLink key={one} href={`?status=${one}`} aria-current={one === open ? "page" : undefined} className="rounded-full border border-border px-3 py-1" onClick={() => setOpen(one)}>
              {one}
            </SwitchLink>
          ))}
        </nav>
        <p>
          {open}, page {page}
        </p>
        <button
          type="button"
          onClick={() => {
            window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}&page=2`);
            setPage(2);
          }}
        >
          Next page
        </button>
        <SwitchStatus />
      </div>
    );
  },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = canvasElement.querySelector<HTMLElement>("#main")!;
    const address = window.location.href;
    await userEvent.click(canvas.getByRole("link", { name: "Accepted" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Status: Accepted is shown."));
    await expect(main.style.minHeight).not.toBe("");
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(main.style.minHeight).toBe(""));
    await expect(canvas.getByRole("status")).toBeEmptyDOMElement();
    window.history.replaceState(null, "", address);
  },
};

/** With two groups, the links that are open now have the same address. It says the one that was used, with the name of its group. */
export const TwoGroups: Story = {
  render: function Work() {
    const [{ section, week }, show] = useState({ section: "friday", week: 1 });
    const pick = "rounded-full border border-border px-3 py-1";
    return (
      <div id="main" className="grid content-start gap-4" onClick={(event) => event.preventDefault()}>
        <nav aria-label="Section" className="flex gap-2">
          {["friday", "tuesday"].map((one) => (
            <SwitchLink key={one} href={`?section=${one}&week=${week}`} aria-current={one === section ? "page" : undefined} className={pick} onClick={() => show({ section: one, week })}>
              {one === "friday" ? "Friday 3:00 PM" : "Tuesday 6:00 PM"}
            </SwitchLink>
          ))}
        </nav>
        <nav aria-label="Week" className="flex gap-2">
          {[1, 2].map((one) => (
            <SwitchLink key={one} href={`?section=${section}&week=${one}`} aria-current={one === week ? "page" : undefined} className={pick} onClick={() => show({ section, week: one })}>
              {one}
            </SwitchLink>
          ))}
        </nav>
        <SwitchStatus />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = canvas.getByRole("status");
    await userEvent.click(canvas.getByRole("link", { name: "2" }));
    await waitFor(() => expect(status).toHaveTextContent("Week: 2 is shown."));
    await userEvent.click(canvas.getByRole("link", { name: "Tuesday 6:00 PM" }));
    await waitFor(() => expect(status).toHaveTextContent("Section: Tuesday 6:00 PM is shown."));
    await userEvent.click(canvas.getByRole("link", { name: "1" }));
    await waitFor(() => expect(status).toHaveTextContent("Week: 1 is shown."));
  },
};
