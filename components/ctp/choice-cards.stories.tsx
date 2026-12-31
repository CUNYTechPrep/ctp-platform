import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { ChoiceCards, type ChoiceCard } from "@/components/ctp/choice-cards";

const CREDIT: ChoiceCard[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "Not sure yet" },
];
const LEVELS: ChoiceCard[] = [
  { value: "2", label: "Accept as FE2", detail: "Shares status, and reviews the pull requests they get" },
  { value: "3", label: "Accept as FE3", detail: "Reviews catch real bugs" },
  { value: "none", label: "Not yet", detail: "Say what's missing. It goes back to Fatima." },
];
const WORK: ChoiceCard[] = [
  { value: "front", label: "Front end" },
  { value: "back", label: "Back end" },
  { value: "ai", label: "AI features" },
];

function PickOne({ legend, about, options, down }: { legend: string; about?: string; options: ChoiceCard[]; down?: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  return <ChoiceCards legend={legend} about={about} options={options} down={down} value={value} onChange={setValue} />;
}
function PickMany() {
  const [value, setValue] = useState<string[]>(["ai"]);
  return <ChoiceCards many legend="What you want to work on" about="Pick at least one." options={WORK} value={value} onChange={setValue} problem={value.length === 0 ? "Pick at least one." : null} />;
}

const meta = { title: "CTP/ChoiceCards", component: PickOne, args: { legend: "Do you need a project for class credit?", about: "Class credit needs a project, so it rules out interview prep.", options: CREDIT } } satisfies Meta<typeof PickOne>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const group = within(within(canvasElement).getByRole("group", { name: "Do you need a project for class credit?" }));
    await userEvent.click(group.getByText("No"));
    await expect(group.getByRole("radio", { name: "No" })).toBeChecked();
    await userEvent.keyboard("{ArrowDown}");
    await expect(group.getByRole("radio", { name: "Not sure yet" })).toBeChecked();
  },
};

/** With something to read for each, they go down. */
export const WithDetails: Story = { args: { legend: "Does it count now?", about: undefined, options: LEVELS, down: true } };

/** More than one can be right. */
export const Several: Story = {
  render: () => <PickMany />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await expect(canvas.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "AI features" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Pick at least one.");
  },
};
