import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { PageSpeed } from "@/components/ctp/page-speed";
import { Button } from "@/components/ui/button";

import { createFetchStub } from "../../.storybook/mocks/fetch-stub";
import { setPathname } from "../../.storybook/mocks/next-navigation";

const sent = createFetchStub(() => new Response(null, { status: 204 }));

/** The Worker's header, which Storybook doesn't send. */
function saysPattern(pattern: string | null) {
  const real = performance.getEntriesByType;
  performance.getEntriesByType = (type) => {
    if (type === "navigation") return [{ serverTiming: pattern ? [{ name: "cache", description: "" }, { name: "page", description: pattern }] : [] }] as unknown as PerformanceEntryList;
    // A test can start in a window that nobody has seen yet.
    return type === "visibility-state" ? [] : real.call(performance, type);
  };
  return () => (performance.getEntriesByType = real);
}

function Pages() {
  const [page, setPage] = useState(1);
  setPathname(`/people/ana-ruiz-${page}`);
  return (
    <>
      <p>Page {page}</p>
      <Button onClick={() => setPage(page + 1)}>Next page</Button>
      <PageSpeed />
    </>
  );
}

const meta = {
  title: "CTP/PageSpeed",
  component: PageSpeed,
  tags: ["!design-system"],
  render: () => <Pages />,
} satisfies Meta<typeof PageSpeed>;

export default meta;
type Story = StoryObj<typeof meta>;

const nextPage = (canvasElement: HTMLElement) => userEvent.click(within(canvasElement).getByRole("button", { name: "Next page" }));
const bodies = () => sent.spy.mock.calls.map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);

const withPattern = (pattern: string | null) => () => {
  const [putBack, unstub] = [saysPattern(pattern), sent.install()];
  return () => {
    putBack();
    unstub();
  };
};

/** Once, when they open another page, with the kind of page and never its address. */
export const OnceForAPage: Story = {
  beforeEach: withPattern("/people/[id]"),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(performance.getEntriesByName("first-contentful-paint")).toHaveLength(1));
    await expect(sent.spy).not.toHaveBeenCalled();
    await nextPage(canvasElement);
    await nextPage(canvasElement);
    document.dispatchEvent(new Event("visibilitychange"));
    await expect(sent.spy).toHaveBeenCalledTimes(1);
    await expect(sent.spy).toHaveBeenCalledWith("/api/page-speed", expect.objectContaining({ method: "POST", credentials: "omit", keepalive: true }));
    const [{ page, ...times } = {}] = bodies();
    await expect(page).toBe("/people/[id]");
    await expect(Object.keys(times)).toContain("firstContent");
    for (const [name, ms] of Object.entries(times)) {
      await expect(["firstContent", "mainContent", "response"]).toContain(name);
      await expect(Number.isInteger(ms)).toBe(true);
    }
  },
};

/** On your own computer the server doesn't say which page it is, so nothing is measured. */
export const NotWhereNothingIsCounted: Story = {
  beforeEach: withPattern(null),
  play: async ({ canvasElement }) => {
    await nextPage(canvasElement);
    await expect(sent.spy).not.toHaveBeenCalled();
  },
};
