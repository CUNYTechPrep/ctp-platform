import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { DevDocText } from "@/components/dev-help/dev-doc";
import { RecordsList } from "@/components/dev-help/records-list";

const DOC = `The first lines say what it's about. See [auth](../auth.md) and [the guide](../../CLAUDE.md).

## Setup

1. Run \`pnpm install\`
2. Then:

\`\`\`bash
pnpm dev
\`\`\`

| Command | What it does |
| --- | --- |
| \`pnpm dev\` | Starts it |
| \`pnpm test\` | Runs the tests |

| | Reads it |
| --- | --- |
| A fellow | No |

> A note about this.

### Setup

\`\`\`mermaid
erDiagram
  users ||--o{ sessions : "signs in with"
\`\`\`

<script>alert(1)</script>`;

const meta = {
  title: "Docs/Docs",
  component: DevDocText,
  args: { file: "docs/adr/example.md", title: "An example", children: DOC },
} satisfies Meta<typeof DevDocText>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Doc: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "auth" })).toHaveAttribute("href", "/dev-help/auth");
    await expect(canvas.getByRole("link", { name: "the guide" })).toHaveAttribute("href", "https://github.com/CUNYTechPrep/ctp-platform/blob/main/CLAUDE.md");
    await expect(canvas.getAllByRole("heading", { name: "Setup" }).map(({ id }) => id)).toEqual(["setup", "setup-1"]);
    await expect(canvas.getByRole("cell", { name: "Runs the tests" })).toBeVisible();
    await expect(canvas.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Command", "What it does", "Reads it"]);
    await expect(canvas.queryByRole("region")).toBeNull();
    await expect(canvas.getByRole("link", { name: "GitHub draws it" })).toHaveAttribute("href", expect.stringContaining("docs/adr/example.md"));
    await expect([...canvasElement.querySelectorAll("script")].filter((script) => script.text.includes("alert(1)"))).toEqual([]);
  },
};

export const Records: Story = {
  render: () => (
    <RecordsList
      records={[
        { url: "/dev-help/adr/2026-12-27-b", title: "Homework goes out when its class starts", date: "2026-12-27", status: "Accepted" },
        { url: "/dev-help/adr/2026-12-19-a", title: "A choice that another one replaced", date: "2026-12-19", status: "Superseded" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => expect(within(canvasElement).getAllByRole("listitem")).toHaveLength(2),
};
