import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { DocsNav } from "@/components/docs/docs-nav";
import { DocsSearch } from "@/components/docs/docs-search";

const search = fn<(url: string) => Response | Promise<Response>>();

const meta = {
  title: "Docs/Menu and search",
  component: DocsNav,
  args: {
    current: "/docs/homework",
    menu: [
      { name: null, pages: [{ url: "/docs", title: "How to use the platform", description: "" }] },
      { name: "Homework", pages: [{ url: "/docs/homework", title: "Doing your homework", description: "" }] },
    ],
  },
  beforeEach: () => {
    search.mockReset();
    const spy = spyOn(window, "fetch").mockImplementation(async (url) => search(String(url)));
    return () => spy.mockRestore();
  },
} satisfies Meta<typeof DocsNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Menu: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[aria-current="page"]')).toHaveTextContent("Doing your homework");
  },
};

/** A long page also has its parts in the menu. */
export const WithTheParts: Story = {
  args: { sections: [{ url: "#saving", title: "Saving" }, { url: "#turning-in", title: "Turning it in" }] },
  play: async ({ canvasElement }) => {
    const [part] = within(canvasElement).getAllByRole("link", { name: "Saving" });
    await expect(part).toHaveAttribute("href", "#saving");
    await expect(part!.closest("ul")!.parentElement).toHaveTextContent(/^Doing your homework/);
  },
};

export const Searching: Story = {
  render: () => <DocsSearch />,
  play: async ({ canvasElement }) => {
    search.mockImplementation(async () => Response.json([{ id: "1", url: "/docs/homework", content: "Doing your homework", type: "page" }, { id: "2", url: "/docs/homework#saving", content: "There's no **save** button, see [this](/docs)", type: "text" }]));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Search help"), "save");
    await expect(await canvas.findByText("2 found")).toBeVisible();
    await expect(search).toHaveBeenLastCalledWith("/api/docs-search?query=save");
    await expect(canvas.getByRole("link", { name: "There's no save button, see this" })).toHaveAttribute("href", "/docs/homework#saving");
  },
};

/** The development help has its own pages, so it has its own search. */
export const SearchingDevelopmentHelp: Story = {
  render: () => <DocsSearch development />,
  play: async ({ canvasElement }) => {
    search.mockImplementation(async () => Response.json([{ id: "1", url: "/dev-help/auth", content: "Auth and sign-in", type: "page" }]));
    await userEvent.type(within(canvasElement).getByLabelText("Search development help"), "auth");
    await expect(await within(canvasElement).findByRole("link", { name: "Auth and sign-in" })).toBeVisible();
    await expect(search).toHaveBeenLastCalledWith("/api/dev-help-search?query=auth");
  },
};

export const NothingFound: Story = {
  render: () => <DocsSearch />,
  play: async ({ canvasElement }) => {
    search.mockImplementation(async () => Response.json([]));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Search help"), "zebra");
    await expect(await canvas.findByText("Nothing about “zebra” here.")).toBeVisible();
  },
};

export const SearchIsDown: Story = {
  render: () => <DocsSearch />,
  play: async ({ canvasElement }) => {
    search.mockImplementation(async () => new Response("no", { status: 500 }));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Search help"), "save");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Search isn't working right now."));
  },
};
