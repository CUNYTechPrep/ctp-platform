import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { ExperimentsView } from "@/app/platform/experiments/experiments-view";
import { PlatformFrame, TESTS } from "@/app/platform/platform-frame";
import { compare } from "@/lib/experiments/compare";
import type { ExperimentSeen } from "@/lib/experiments/results";

// Made up, all of it.
const metric = { name: "core.profile.updated", about: "A person saved their own profile." };
const off = { people: 210, did: 42 };
const on = { people: 205, did: 78 };
const test = { id: "made-up", versions: [{ key: "off", weight: 50 }, { key: "on", weight: 50 }], endsAt: new Date("2027-04-01T12:00:00Z") };
const running: ExperimentSeen = {
  key: "flag_made_up", flag: "profile_short_form", test, expects: "More fellows finish their profile when it asks for less at once.", metric, state: "running",
  startedAt: new Date("2027-03-04T12:00:00Z"), endsAt: test.endsAt, stoppedAt: null, picked: null,
  versions: [{ key: "off", planned: 50, people: 230, result: off, compared: null }, { key: "on", planned: 50, people: 226, result: on, compared: compare(off, on) }],
};
const early: ExperimentSeen = { ...running, key: "flag_early", flag: "events_waitlist", test: null, expects: "More people come when there's a waiting list.", state: "over", versions: [{ key: "off", planned: 34, people: 9, result: { people: 6, did: 1 }, compared: null }, { key: "short", planned: 33, people: 8, result: { people: 7, did: 2 }, compared: compare({ people: 6, did: 1 }, { people: 7, did: 2 }) }, { key: "long", planned: 33, people: 3, result: null, compared: null }] };
const stopped: ExperimentSeen = { ...running, key: "flag_done", flag: "showcase_new_layout", test: null, state: "stopped", stoppedAt: new Date("2027-02-20T12:00:00Z"), startedAt: new Date("2027-01-20T12:00:00Z"), picked: "on" };

const meta = {
  title: "Pages/Experiments",
  component: ExperimentsView,
  args: { experiments: [running, early, stopped], days: 7, stoppable: { flag_made_up: { flag: "profile_short_form", test } } },
  parameters: { layout: "padded" },
  render: (args) => (
    <PlatformFrame views={[]} slug={TESTS.slug} title="Experiments" days={null}>
      <ExperimentsView {...args} />
    </PlatformFrame>
  ),
} satisfies Meta<typeof ExperimentsView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What came of each version, and whether that can be chance. */
export const Results: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("article", { name: "profile_short_form" })).getByText(/^More: \+18 points, likely \+\d+ to \+\d+$/)).toBeVisible();
    await expect(within(canvas.getByRole("article", { name: "events_waitlist" })).getByText("Too few people so far")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: /Stop the test/ })).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "Stop the test of profile_short_form" }));
    const off = await screen.findByRole("button", { name: "Off, nobody gets it" });
    await waitFor(() => expect(off).toBeVisible());
  },
};

export const NoneYet: Story = { args: { experiments: [], stoppable: {} } };
