import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ProblemText } from "@/components/homework/problem-text";

const text = `A plant app sends **one** reminder every morning.

1. Return the names of the plants that are due.
2. If none are, return \`[]\`.

- Nothing here is real.

One more step:

3. Send it.

\`\`\`
["Fern", "Basil"]
\`\`\`

<script>window.ran = true</script>

See [the docs](https://example.com/docs).`;

const meta = { title: "Homework/ProblemText", component: ProblemText, args: { children: text } } satisfies Meta<typeof ProblemText>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "the docs" })).toHaveAttribute("href", "https://example.com/docs");
    // A list that carries on keeps its number.
    await expect([...canvasElement.querySelectorAll("ol")].map(({ start }) => start)).toEqual([1, 3]);
    // HTML shows as the text it is.
    await expect(within(canvasElement).getByText("<script>window.ran = true</script>")).toBeVisible();
    await expect(window).not.toHaveProperty("ran");
  },
};
