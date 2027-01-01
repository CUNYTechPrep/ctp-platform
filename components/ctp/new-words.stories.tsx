import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { newWords } from "@/lib/badges/new-words";

import { MarkedText } from "./new-words";

const meta = { title: "CTP/NewWords", component: MarkedText } satisfies Meta<typeof MarkedText>;
export default meta;

/** What was there before is plain. A screen reader hears "New" before each piece. */
export const InTheMiddleAndAtTheEnd: StoryObj<typeof meta> = {
  args: { pieces: newWords("I reviewed Ben's pull request.", "I carefully reviewed Ben's pull request. I caught that rooms closing at midnight showed as open.") },
  render: (args) => (
    <p className="max-w-prose">
      <MarkedText {...args} />
    </p>
  ),
  play: async ({ canvasElement }) => {
    await expect([...canvasElement.querySelectorAll("ins")].map((one) => one.textContent)).toEqual(["New: carefully", "New: I caught that rooms closing at midnight showed as open."]);
  },
};
