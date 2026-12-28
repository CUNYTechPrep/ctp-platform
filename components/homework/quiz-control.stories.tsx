import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { QuizControl, type QuizPost } from "@/components/homework/quiz-control";

const post = fn<QuizPost>();

const meta = {
  title: "Homework/QuizControl",
  component: QuizControl,
  args: {
    itemId: "quiz",
    versionId: "quiz-1",
    title: "The park quiz",
    canOpen: true,
    sections: [
      { id: "fri", name: "Friday 3:00 PM", state: "open", turnedIn: 12, working: 1 },
      { id: "tue", name: "Tuesday 6:00 PM", state: "waiting", turnedIn: 0, working: 0 },
      { id: "wed", name: "Wednesday 6:00 PM", state: "closed", turnedIn: 20, working: 0 },
    ],
    post,
  },
  beforeEach: () => {
    post.mockReset();
    post.mockResolvedValue({ ok: true });
  },
} satisfies Meta<typeof QuizControl>;

export default meta;
type Story = StoryObj<typeof meta>;

const page = () => within(document.body);

export const Opening: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Open the quiz for Tuesday 6:00 PM" }));
    await userEvent.click(await page().findByRole("button", { name: "Open the quiz" }));
    await expect(post).toHaveBeenCalledWith("/api/admin/homework/versions/quiz-1/publish", { sectionIds: ["tue"] });
    await waitFor(() => expect(page().queryByRole("dialog")).toBeNull());
  },
};

export const Closing: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button", { name: /Wednesday/ })).toBeNull();
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Close the quiz for Friday 3:00 PM" }));
    await waitFor(() => expect(page().getByText(/1 fellow didn't turn it in yet/)).toBeVisible());
    await expect(post).not.toHaveBeenCalled();
    await userEvent.click(page().getByRole("button", { name: "Close the quiz" }));
    await expect(post).toHaveBeenCalledWith("/api/admin/homework/quizzes/quiz/close", { sectionId: "fri" });
    await waitFor(() => expect(page().queryByRole("dialog")).toBeNull());
  },
};

export const ItDidntWork: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue(null);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Close the quiz for Friday 3:00 PM" }));
    await userEvent.click(await page().findByRole("button", { name: "Close the quiz" }));
    await expect(await page().findByRole("alert")).toHaveTextContent("can't be reached");
  },
};
