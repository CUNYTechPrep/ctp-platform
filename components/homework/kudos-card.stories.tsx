import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { KudosCard } from "./kudos-card";

const meta = { title: "Homework/KudosCard", component: KudosCard, args: { sprint: { sprint: 2, weeks: [5, 6] }, entry: "/homework/week/6/self-advocacy" } } satisfies Meta<typeof KudosCard>;
export default meta;

/** On the homework page until they give one this sprint. */
export const NoneThisSprint: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const card = within(within(canvasElement).getByRole("region", { name: "Who helped you in Sprint 2?" }));
    await expect(card.getByText(/Weeks 5 and 6 are still without one/)).toBeVisible();
    await expect(card.getByRole("link", { name: "Give kudos" })).toHaveAttribute("href", "/homework/week/6/self-advocacy#kudos");
  },
};
