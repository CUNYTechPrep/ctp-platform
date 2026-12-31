import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { AwayBlock, FreePlace, Lane, RoomHint, SizeCard, SprintRoom, WaitsFor, type RoomWeek, type Spot } from "@/components/ctp/sprint-room";
import { Button } from "@/components/ui/button";

const WEEKS: RoomWeek[] = [
  { name: "Week 1", due: "due Fri, Mar 12", now: true },
  { name: "Week 2", due: "due Fri, Mar 19" },
];
const TODAY = 1.43;

const meta = {
  title: "CTP/SprintRoom",
  component: SprintRoom,
  args: { label: "Sprint 2", weeks: WEEKS, children: null },
} satisfies Meta<typeof SprintRoom>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A sprint that's on. The line is today, and stripes go from the day a card was due to today. */
export const Default: Story = {
  args: {
    today: { at: TODAY, says: "Today, Wed, Mar 10" },
    children: (
      <>
        <Lane name="Ana Lima" tag="Platform" note="1 card">
          <SizeCard title="Search by campus" size="large" at={{ week: 0 }} when="The whole sprint" is="open" says="Working on it" href="https://github.com/night-owls/quiet-rooms/issues/5" />
        </Lane>
        <Lane name="Ben Cole" note="2 cards">
          <SizeCard title="Quiet hours filter" size="medium" at={{ week: 0 }} when="Week 1" is="done" />
          <SizeCard title="Live noise, sample data" size="medium" at={{ week: 1 }} when="Week 2" is="open" says="Next" />
        </Lane>
        <Lane name="Fatima Mensah" tag="TPM" note="2 cards">
          <SizeCard title="Color-blind colors" size="small" at={{ week: 0 }} when="Week 1" is="review" trouble says="Its pull request needs a review" overdue={{ today: TODAY }} />
          <SizeCard title="Report a place" size="small" at={{ week: 1 }} when="Week 2" is="open" says="Next" />
        </Lane>
        <Lane name="Leo Park" tag="DevOps" note="1 card">
          <SizeCard title="Map jumps on phones" size="small" at={{ week: 0 }} when="Week 1" is="done" />
          <AwayBlock at={{ week: 1 }} when="Week 2" />
        </Lane>
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fatima = within(canvas.getByRole("group", { name: "Fatima Mensah" }));
    // The stripes are decoration, so the card says it.
    const late = fatima.getByText("Color-blind colors").closest("li")!;
    await expect(late).toHaveTextContent("Week 1, overdue.");
    await expect(fatima.getAllByRole("listitem")).toHaveLength(2);
    await expect(within(canvas.getByRole("group", { name: "Leo Park" })).getByText("Away").closest("li")).toHaveTextContent("Away, Week 2");
    // A card is as wide as the work is big.
    const width = (title: string) => canvas.getByText(title).closest("li")!.getBoundingClientRect().width;
    if (window.innerWidth >= 768) {
      await expect(width("Search by campus")).toBeGreaterThan(1.9 * width("Quiet hours filter"));
      await expect(width("Quiet hours filter")).toBeGreaterThan(1.9 * width("Map jumps on phones"));
    }
  },
};

/** Before the sprint. A dashed card isn't on GitHub yet. One that doesn't fit goes to someone who has room, or to the Backlog. */
export const Planning: Story = {
  args: {
    weeks: WEEKS.map(({ name, due }) => ({ name, due })),
    children: (
      <>
        <Lane name="Ben Cole" note="1 too many" full>
          <SizeCard title="Quiet hours filter" size="medium" at={{ week: 0 }} when="Week 1" is="planned" says="Medium. #3, carried over" />
          <SizeCard title="Live noise level" size="medium" at={{ week: 1 }} when="Week 2" is="new" />
          <SizeCard title="Map jumps on phones" size="small" at={{ week: 1 }} when="Week 2" is="planned" trouble says="No room for it this week" />
        </Lane>
        <Lane name="Fatima Mensah" tag="TPM" note="Room for 2">
          <SizeCard title="Color-blind colors" size="small" at={{ week: 0 }} when="Week 1" is="new" />
          <FreePlace at={{ week: 0, half: 2 }} when="Fatima, Week 1" />
          <SizeCard title="Report a place" size="small" at={{ week: 1 }} when="Week 2" is="new" />
          <FreePlace at={{ week: 1, half: 2 }} when="Fatima, Week 2" />
        </Lane>
      </>
    ),
  },
};

function Moves() {
  const [picked, setPicked] = useState(false);
  const [at, setAt] = useState<Spot>({ week: 0 });
  const put = (to: Spot) => () => { setAt(to); setPicked(false); };
  return (
    <SprintRoom label="Sprint 2" weeks={WEEKS}>
      <Lane name="Maya Okafor" note="Room for 3">
        <SizeCard title="Take a photo down" size="small" at={at} when={`Week ${at.week + 1}`} is="planned" picked={picked}>
          <Button type="button" size="sm" variant="outline" aria-pressed={picked} onClick={() => setPicked(!picked)}>Move<span className="sr-only"> Take a photo down</span></Button>
        </SizeCard>
        {picked && at.week !== 0 && <FreePlace at={{ week: 0 }} when="Maya, Week 1" onPut={put({ week: 0 })} />}
        {picked && at.week !== 1 && <FreePlace at={{ week: 1 }} when="Maya, Week 2" onPut={put({ week: 1 })} />}
      </Lane>
    </SprintRoom>
  );
}

/** Press Move, and then a place that fits. It works without a mouse, so dragging is never the only way. */
export const PickedUp: Story = {
  render: () => <Moves />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("button", { name: "Move Take a photo down" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(canvas.getByRole("button", { name: "Fits here (Maya, Week 2)" }));
    await expect(canvas.getByText("Take a photo down", { selector: "p" }).closest("li")).toHaveTextContent("Week 2.");
  },
};

/** The part after an overdue card can have another card in it. Then the stripes are a strip above that one. */
export const OverdueNextToACard: Story = {
  args: {
    today: { at: TODAY, says: "Today, Wed, Mar 10" },
    children: (
      <Lane name="Fatima Mensah" tag="TPM" note="2 cards">
        <SizeCard title="Color-blind colors" size="small" at={{ week: 0 }} when="Week 1" is="open" trouble says="Late" overdue={{ today: TODAY, shared: true }} />
        <SizeCard title="Report a place" size="small" at={{ week: 0, half: 2 }} when="Week 1" is="open" says="Next" />
      </Lane>
    ),
  },
};

/** Something waits for another team, and both are due the same week. The card says it too. */
export const WaitsForAnotherTeam: Story = {
  args: {
    children: (
      <>
        <Lane name="Ben Cole" note="1 card">
          <SizeCard title="Live noise level" size="medium" at={{ week: 1 }} when="Week 2" is="planned" trouble says="Its blocker is due the same day" />
        </Lane>
        <WaitsFor from={3} to={3} weeks={2} says="Live noise level waits for Noise data of Day Larks" />
        <Lane name="Day Larks" note="Other team" other>
          <SizeCard title="Noise data" size="medium" at={{ week: 1 }} when="Week 2" is="planned" says="Due Mar 19 too" />
        </Lane>
        <RoomHint
          at={{ week: 1 }}
          actions={<><Button size="sm">Use sample data</Button><Button size="sm" variant="ghost">Leave it</Button></>}
        >
          <p className="font-semibold">These two are due the same week.</p>
          <p>Could Ben start with sample data?</p>
        </RoomHint>
      </>
    ),
  },
};

/** On a phone the weeks are beside each other, and nothing goes over the edge. */
export const OnAPhone: Story = {
  ...Default,
  tags: ["!design-system"],
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const room = within(canvasElement).getByRole("region", { name: "Sprint 2" });
    await expect(room.scrollWidth).toBeLessThanOrEqual(room.clientWidth);
  },
};
