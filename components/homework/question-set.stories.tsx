import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { QuestionSet, QuestionStatus } from "@/components/homework/question-set";
import type { KeyPart, Question, Replies } from "@/lib/homework/questions";
import { SAMPLE_TESTS } from "@/lib/runner/sample";

const questions: Question[] = [
  { type: "choice", prompt: "The snack bar looks up a price by the name of the snack. What fits best?", options: ["An array, searched from the start", "A map from each name to its price", "```ts\nconst prices = [\"pretzel\", 3];\n```"], several: false },
  { type: "choice", prompt: "Which of these change the list they're called on?", options: ["`push`", "`map`", "`sort`"], several: true },
  { type: "choice", prompt: "Can two orders have the same id?", options: ["Yes", "No"], several: false },
  { type: "code", prompt: "Write a function that finds the longest name.", starters: { typescript: { functionName: SAMPLE_TESTS.function.typescript, code: "function longestName(names: string[]): string {\n  return \"\";\n}\n" } }, params: SAMPLE_TESTS.params, tests: SAMPLE_TESTS.tests },
];
const replies: Replies = { "1": { picked: [1] }, "2": { picked: [0] } };
const answerKey: KeyPart[] = [
  { right: [1], solution: null, why: "A map goes straight to the name." },
  { right: [0, 2], solution: null, why: null },
  { right: [1], solution: null, why: null },
  { right: null, solution: { typescript: "function longestName(names: string[]): string {\n  return names[0] ?? \"\";\n}\n" }, why: "Start with nothing and keep the longer one." },
];
const makeRunner = () => ({ warm: () => {}, dispose: () => {}, run: () => ({ ended: new Promise<never>(() => {}), stop: () => {} }) });
const onChange = fn();

const meta = {
  title: "Homework/QuestionSet",
  component: QuestionSet,
  args: { questions, replies: {}, answerKey: null, readOnly: false, makeRunner, onChange },
  decorators: [(Story) => <div className="max-w-3xl"><Story /></div>],
  beforeEach: () => {
    onChange.mockReset();
  },
} satisfies Meta<typeof QuestionSet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Answering: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("A map from each name to its price"));
    await expect(onChange).toHaveBeenLastCalledWith({ "1": { picked: [1] } });
    await userEvent.click(canvas.getByLabelText("sort"));
    await userEvent.click(canvas.getByLabelText("push"));
    await expect(onChange).toHaveBeenLastCalledWith({ "2": { picked: [0, 2] } });
    await userEvent.click(canvas.getByLabelText("sort"));
    await expect(onChange).toHaveBeenLastCalledWith({ "2": { picked: [0] } });
    await expect(canvas.queryByText("Right answer")).toBeNull();
  },
};

export const WithTheRightAnswers: Story = {
  args: { replies, answerKey, readOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Right")).toHaveLength(1);
    await expect(canvas.getByText("Not right")).toBeVisible();
    await expect(canvas.getByText("No answer")).toBeVisible();
    await expect(canvas.getAllByText("Right answer")).toHaveLength(4);
    await expect(canvas.getByLabelText(/A map from each name/)).toBeDisabled();
    await userEvent.click(canvas.getByText("Solution to question 4"));
    await expect(canvas.getByText("For TAs and instructors. Fellows never see this.")).toBeVisible();
  },
};

export const OnAPhone: Story = { args: { replies }, globals: { viewport: { value: "mobile1" } } };

export const HowFarTheyAre: Story = {
  render: () => (
    <div className="grid gap-4">
      <QuestionStatus questions={questions} replies={replies} results={null} closed={false} />
      <QuestionStatus questions={questions} replies={replies} results={{ score: { right: 1, of: 3, code: 1, codeAnswered: 0 }, key: [] }} closed />
      <QuestionStatus questions={questions} replies={replies} results="waiting" closed />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("2 of 4 answered.")).toBeVisible();
    await expect(canvas.getByText("1 of 3 right. The question with code isn't counted.")).toBeVisible();
    await expect(canvas.getByText("You'll see how you did once every section is done with this.")).toBeVisible();
  },
};
