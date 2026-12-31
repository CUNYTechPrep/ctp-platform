import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { LadderTable, PartAtEveryLevel, RubricParts, RubricRows } from "./rubric";

const meta = { title: "Advancement/Rubric", parameters: { layout: "padded" } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const texts = (root: HTMLElement, tag: string) => [...root.querySelectorAll(tag)].map(({ textContent }) => textContent);

/** A fellow's own level next to the next one. */
export const NowAndNext: Story = {
  render: () => <RubricRows level={2} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "What FE2 and FE3 ask for" })).toBeVisible();
    await expect(texts(canvasElement, "h4")).toEqual(["Agents", "Execution", "Ownership", "Collaboration"]);
    await expect(texts(canvasElement, "dt").slice(0, 2)).toEqual(["FE2, now", "FE3, next"]);
    await expect(canvas.getByText("You plan your approach and catch the edge cases before you build")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "See all four levels" })).toHaveAttribute("href", "/docs/levels");
  },
};

/** On their own page it says how many of their claims were accepted, right under each part. */
export const WithWhatWasAccepted: Story = {
  render: () => <RubricParts level={2} heading="h3" accepted={{ agents: 2, execution: 1, ownership: 0, collaboration: 0 }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole("listitem").map((part) => part.querySelector("h3 + p")?.textContent)).toEqual(["2 accepted", "1 accepted", "None accepted yet", "None accepted yet"]);
  },
};

/** Nothing comes after the last one. */
export const TheLastLevel: Story = {
  render: () => <RubricRows level={4} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { name: "What FE4 asks for" })).toBeVisible();
    await expect(new Set(texts(canvasElement, "dt"))).toEqual(new Set(["FE4, now"]));
  },
};

/** For a TA, whose page doesn't say what level the fellow is at. */
export const EveryLevel: Story = {
  render: () => <PartAtEveryLevel part="ownership" />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByText("What each level asks for"));
    await expect(texts(canvasElement, "dt")).toEqual(["FE1", "FE2", "FE3", "FE4"]);
    await expect(within(canvasElement).getByText("You break down vague requirements and deliver what you said you would")).toBeVisible();
  },
};

/** On the help page. */
export const TheWholeLadder: Story = {
  render: () => <LadderTable />,
  play: async ({ canvasElement }) => expect(texts(canvasElement, "h2")).toEqual(["FE1, Building Foundations", "FE2, Contributing", "FE3, Independent", "FE4, Force Multiplier"]),
};
