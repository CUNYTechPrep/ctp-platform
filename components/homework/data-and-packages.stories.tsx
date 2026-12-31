import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { DataAndPackages } from "@/components/homework/data-and-packages";

const meta = {
  title: "Homework/DataAndPackages",
  component: DataAndPackages,
  args: { itemId: "plants", slug: "tallest-plant", files: [{ name: "plants.csv", bytes: 18_400 }, { name: "a-long-name-for-the-weather-in-every-borough-by-day.json", bytes: 812 }], packages: ["numpy", "pandas"], hasCode: true },
} satisfies Meta<typeof DataAndPackages>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What a data science problem brings along. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "plants.csv" })).toHaveAttribute("href", "/api/homework/items/plants/data/plants.csv");
    await expect(canvas.getByText("18 KB")).toBeInTheDocument();
    await expect(canvas.getByText("This one uses numpy and pandas.")).toBeInTheDocument();
    await expect(canvas.getByText(/can’t open these files or use packages yet/)).toBeInTheDocument();
  },
};

/** The preview of a draft links to that version's data. */
export const Preview: Story = {
  args: { versionId: "draft", files: [{ name: "plants.csv", bytes: 18_400 }], packages: [] },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "plants.csv" })).toHaveAttribute("href", "/api/homework/items/plants/data/plants.csv?version=draft");
  },
};

/** Staff who look after more than one section get the file of the one they have open. */
export const InOneSection: Story = {
  args: { inSection: "?section=friday", files: [{ name: "plants.csv", bytes: 18_400 }], packages: [] },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "plants.csv" })).toHaveAttribute("href", "/api/homework/items/plants/data/plants.csv?section=friday");
    await expect(canvas.getByText(/can’t open this file yet/)).toBeInTheDocument();
  },
};

/** A notebook comes first, and the data goes next to it. */
export const WithNotebook: Story = {
  args: { files: [{ name: "a-very-old-list.csv", bytes: 900 }, { name: "notebook.ipynb", bytes: 6_200 }], hasCode: false },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Notebook and data" })).toBeInTheDocument();
    await expect(within(canvas.getByRole("list")).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/api/homework/items/plants/data/notebook.ipynb", "/api/homework/items/plants/data/a-very-old-list.csv"]);
    // By its problem, or the second one someone downloads is "notebook (1)".
    await expect(canvas.getByRole("link", { name: "Download tallest-plant.ipynb" })).toHaveAttribute("download", "tallest-plant.ipynb");
    await expect(canvas.getByRole("link", { name: /^JupyterLab/ })).toHaveAttribute("href", "https://jupyter.org/install");
    await expect(canvas.getByText(/Put the data in a folder called/)).toBeInTheDocument();
    await expect(canvas.queryByText(/The code box on this page/)).not.toBeInTheDocument();
  },
};

/** The code box says what it can't do with it. */
export const OnlyNotebook: Story = {
  args: { files: [{ name: "notebook.ipynb", bytes: 6_200 }], packages: [] },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Notebook" })).toBeInTheDocument();
    await expect(canvas.queryByText(/Put the data/)).not.toBeInTheDocument();
    await expect(canvas.getByText(/can’t run a notebook yet/)).toBeInTheDocument();
  },
};

export const OnlyPackages: Story = { args: { files: [] }, tags: ["!design-system"] };
