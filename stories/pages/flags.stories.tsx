import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { FlagsView } from "@/app/platform/flags/flags-view";
import { FLAGS, PlatformFrame } from "@/app/platform/platform-frame";
import type { FlagOverview } from "@/lib/experiments/flag-overview";
import type { Rollout } from "@/lib/experiments/flag-rollout";
import { sampleFlagUses } from "@/lib/observability/sample";

// Made up, all of it.
const allDays = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06", "2027-03-07"];
const waitlist: Rollout = { enabled: true, percent: 25, roles: ["FELLOW"] };
const overview: FlagOverview = {
  counts: "ok",
  people: 94,
  allDays,
  flags: [
    {
      key: "events_waitlist",
      description: "A waiting list for events that are full.",
      locked: false, waits: false, version: null, test: null,
      rollout: waitlist,
      updatedAt: new Date("2027-03-04T15:20:00Z"),
      reaches: 17,
      uses: [...sampleFlagUses(allDays.slice(0, 3), "events_waitlist", 5), ...sampleFlagUses(allDays.slice(3), "events_waitlist", 25)],
      moves: [{ at: new Date("2027-03-04T15:20:00Z"), from: { ...waitlist, percent: 5 }, to: waitlist }],
    },
    { key: "showcase_new_layout", description: "The new project pages for demo night.", locked: false, waits: false, version: null, test: null, rollout: { enabled: false, percent: 0, roles: [] }, updatedAt: new Date("2027-02-20T18:00:00Z"), reaches: 0, uses: [], moves: [] },
  ],
};
const request = fn<typeof fetch>();
const bodies = () => request.mock.calls.map(([, init]) => [init!.method, JSON.parse(String(init!.body))]);

const meta = {
  title: "Pages/Feature flags",
  component: FlagsView,
  args: { overview, access: "all" },
  parameters: { layout: "padded" },
  render: (args) => (
    <PlatformFrame views={[]} slug={FLAGS.slug} title="Feature flags" days={7}>
      <FlagsView {...args} />
    </PlatformFrame>
  ),
  beforeEach: () => {
    const real = globalThis.fetch;
    request.mockReset();
    request.mockImplementation(async () => Response.json({ ok: true }));
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (String(input).includes("/api/admin/flags") ? request(input, init) : real(input, init))) as typeof fetch;
    return () => {
      globalThis.fetch = real;
    };
  },
} satisfies Meta<typeof FlagsView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Off is one press. */
export const TurnOff: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("17 of 94 people")).toBeVisible();
    const checks = within(canvas.getByRole("region", { name: /Checks each day$/ }));
    for (const part of ["On", "Off"]) await expect(checks.getAllByText(part)[0]).toBeVisible();
    await expect(canvas.getByText("Fellow, 5% → Fellow, 25%", { selector: "li" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn off events_waitlist" }));
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    await expect(bodies()).toEqual([["PUT", { key: "events_waitlist", off: true }]]);
    // It says so right away, also when the page takes long to load again. The button is gone, so the focus is on what happened.
    const said = await canvas.findByText(/^Off for everyone since \d{1,2}:\d\d [AP]M$/);
    await expect(said).toHaveFocus();
    await expect(said).toHaveAttribute("role", "status");
    const flag = within(canvas.getByRole("article", { name: "events_waitlist" }));
    await expect(flag.getAllByText("Off")[0]).toBeVisible();
    await expect(flag.queryByRole("button", { name: "Turn off events_waitlist" })).toBeNull();
  },
};

/** Then the time is the saved one, in New York. Once it's on again, it doesn't say that it's off. */
export const TurnOffAndOnAgain: Story = {
  tags: ["!design-system"],
  render: function OffAndOn(args) {
    const [now, setNow] = useState(args.overview);
    useEffect(() => {
      const saved = [{ rollout: { ...waitlist, enabled: false }, updatedAt: new Date("2027-03-07T19:14:00Z") }, { rollout: waitlist, updatedAt: new Date("2027-03-07T19:20:00Z") }];
      routerMock.refresh.mockImplementation(() => {
        const next = saved.shift();
        if (next) setNow((old) => ({ ...old, flags: old.flags.map((flag) => (flag.key === "events_waitlist" ? { ...flag, ...next } : flag)) }));
      });
      return () => void routerMock.refresh.mockReset();
    }, []);
    return <FlagsView {...args} overview={now} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Turn off events_waitlist" }));
    await expect(await canvas.findByText("Off for everyone since 2:14 PM")).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Turn on events_waitlist" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Turn off events_waitlist" })).toBeVisible());
    await expect(canvas.queryByText(/^Off for everyone since/)).toBeNull();
  },
};

/** It didn't work, so it's still on and the focus stays on the button. */
export const TurnOffRefused: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    request.mockResolvedValue(Response.json({ message: "The database didn't answer." }, { status: 503 }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn off events_waitlist" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The database didn't answer.");
    await expect(canvas.getByRole("button", { name: "Turn off events_waitlist" })).toHaveFocus();
    await expect(canvas.queryByText(/^Off for everyone since/)).toBeNull();
  },
};

/** It asks again before a flag is on for everyone. */
export const TurnOnForEveryone: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Turn on showcase_new_layout" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "100%" }));
    await waitFor(() => expect(dialog.getByText("Everyone")).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(dialog.getByText("Turn showcase_new_layout on for everyone?")).toBeVisible());
    await expect(request).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Turn on for everyone" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(bodies()).toEqual([["PUT", { key: "showcase_new_layout", percent: 100, roles: [], seen: "2027-02-20T18:00:00.000Z" }]]);
  },
};

/** Someone else was first, so it says so and nothing is lost. */
export const SomeoneElseChangedIt: Story = {
  play: async ({ canvasElement }) => {
    request.mockResolvedValue(Response.json({ message: "Someone changed this flag since you opened the page." }, { status: 409 }));
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Change rollout events_waitlist" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("checkbox", { name: "TA" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent("Someone changed this flag");
    await expect(bodies()).toEqual([["PUT", { key: "events_waitlist", percent: 25, roles: ["FELLOW", "TA"], seen: "2027-03-04T15:20:00.000Z" }]]);
  },
};

/** The page shows the newer rollout then, so the form is gone. It still says why. */
export const TheirChangeShowsUp: Story = {
  render: function TheirChange(args) {
    const [now, setNow] = useState(args.overview);
    useEffect(() => {
      routerMock.refresh.mockImplementation(() => setNow((old) => ({ ...old, flags: old.flags.map((flag) => (flag.key === "events_waitlist" ? { ...flag, rollout: { ...waitlist, percent: 40 }, updatedAt: new Date("2027-03-05T10:00:00Z") } : flag)) })));
      return () => void routerMock.refresh.mockReset();
    }, []);
    return (
      <PlatformFrame views={[]} slug={FLAGS.slug} title="Feature flags" days={7}>
        <FlagsView {...args} overview={now} />
      </PlatformFrame>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    request.mockResolvedValue(Response.json({ message: "Someone changed this flag since you opened the page." }, { status: 409 }));
    await userEvent.click(canvas.getByRole("button", { name: "Change rollout events_waitlist" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Someone changed this flag");
    await expect(canvas.getAllByText("Fellow, 40%").length).toBeGreaterThan(0);
  },
};

/** In the code, and nobody has changed it on this site yet. */
export const NobodySetItYet: Story = {
  args: { overview: { ...overview, flags: [{ ...overview.flags[1]!, updatedAt: null }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Not yet")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn on showcase_new_layout" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(bodies()).toEqual([["PUT", { key: "showcase_new_layout", percent: 10, roles: [], seen: null }]]);
  },
};

/** It can't be closed while it's sending, so what comes back never closes another one. */
export const Slowly: Story = {
  play: async ({ canvasElement }) => {
    let answer: (response: Response) => void = () => {};
    request.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Turn on showcase_new_layout" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Turn on" }));
    await expect(await dialog.findByRole("button", { name: "Saving…" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    // It can still be fading in.
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
    answer(Response.json({ ok: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

/** The live site starts without any. */
export const None: Story = {
  args: { overview: { ...overview, flags: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("There are no flags yet.")).toBeVisible();
  },
};

/** Fellows change every flag, except a locked one. */
export const AsAFellow: Story = {
  args: { access: "unlocked", overview: { ...overview, flags: overview.flags.map((flag) => ({ ...flag, locked: flag.key === "events_waitlist" })) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("article", { name: "events_waitlist" })).queryByRole("button", { name: /Turn|Change/ })).toBeNull();
    await expect(canvas.getByText("Protected code uses this one, so only CTP's staff can change it.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Turn on showcase_new_layout" })).toBeEnabled();
    await expect(canvas.getByText(/A new flag comes in with the PR that uses it\./)).toBeVisible();
  },
};

/** Protected code started to use a flag that was on. It's off until staff look at whom it's for, and turn it on. */
export const JustLocked: Story = {
  args: { overview: { ...overview, flags: [{ ...overview.flags[0]!, locked: true, waits: true, reaches: 0, rollout: { ...waitlist, enabled: false } }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("It was on before it was locked, so it's off for everyone until you turn it on again.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Turn on events_waitlist" })).toBeEnabled();
    await expect(canvas.queryByRole("button", { name: "Turn off events_waitlist" })).toBeNull();
  },
};

/** What TAs and instructors get: the same numbers, and no buttons. */
export const OnlyLooking: Story = {
  args: { access: "none", overview: { ...overview, counts: "off" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: /Turn|Change|Start/ })).toBeNull();
    await expect(canvas.getAllByText("Not connected to Cloudflare here.")).toHaveLength(2);
  },
};

const test = { id: "made-up", versions: [{ key: "off", weight: 50 }, { key: "short", weight: 50 }], endsAt: new Date("2027-04-02T15:20:00Z") };

/** Splits people between the versions. */
export const StartATest: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Start A/B test of events_waitlist" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Add a version" }));
    await expect(dialog.getByRole("spinbutton", { name: "Share of version 1, in percent" })).toHaveValue(34);
    await userEvent.type(dialog.getByRole("textbox", { name: "Version 3" }), "short");
    await userEvent.type(dialog.getByRole("textbox", { name: "What you expect, and why" }), "More people sign up with a list.");
    await userEvent.clear(dialog.getByRole("spinbutton", { name: "Share of version 1, in percent" }));
    await userEvent.type(dialog.getByRole("spinbutton", { name: "Share of version 1, in percent" }), "40");
    await userEvent.click(dialog.getByRole("button", { name: "Start the test" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent("The shares have to add up to 100%.");
    await userEvent.clear(dialog.getByRole("spinbutton", { name: "Share of version 1, in percent" }));
    await userEvent.type(dialog.getByRole("spinbutton", { name: "Share of version 1, in percent" }), "34");
    await userEvent.click(dialog.getByRole("button", { name: "Start the test" }));
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    await expect(bodies()[0]).toEqual(["POST", { key: "events_waitlist", versions: [{ key: "off", weight: 34 }, { key: "on", weight: 33 }, { key: "short", weight: 33 }], metric: "core.user.signed_in", expects: "More people sign up with a list.", days: 28, percent: 25, roles: ["FELLOW"], seen: "2027-03-04T15:20:00.000Z" }]);
  },
};

/** A flag with a test can only be turned off, or its test stopped. */
export const StopATest: Story = {
  args: { access: "unlocked", overview: { ...overview, flags: overview.flags.map((flag) => (flag.key === "events_waitlist" ? { ...flag, test } : flag)) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("off 50%, short 50%, until Apr 2")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Change rollout events_waitlist" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Stop the test of events_waitlist" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Everyone gets short" }));
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    await expect(bodies()[0]).toEqual(["PUT", { key: "events_waitlist", test: "made-up", pick: "short" }]);
  },
};
