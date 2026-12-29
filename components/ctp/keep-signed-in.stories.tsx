import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { KeepSignedIn } from "@/components/ctp/keep-signed-in";
import { Button } from "@/components/ui/button";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { setPathname } from "../../.storybook/mocks/next-navigation";

const session = createFetchStub(() => jsonResponse(null));

function Pages({ renews }: { renews: boolean }) {
  const [page, setPage] = useState(1);
  setPathname(`/${page}`);
  return (
    <>
      <Button onClick={() => setPage(page + 1)}>Next page</Button>
      <KeepSignedIn renews={renews} />
    </>
  );
}

const meta = {
  title: "CTP/KeepSignedIn",
  component: KeepSignedIn,
  tags: ["!design-system"],
  args: { renews: true },
  render: ({ renews }) => <Pages renews={renews} />,
  beforeEach: session.install,
} satisfies Meta<typeof KeepSignedIn>;

export default meta;
type Story = StoryObj<typeof meta>;

const HOUR = 3_600_000;

/** Opens pages and comes back to the tab, now and on later days, and counts how often it asked. */
const asks = (first: number): Story["play"] => async ({ canvasElement }) => {
  // Not a spy: the test runner reads the clock too, and a clock that stands still stops it.
  const real = Date.now;
  const at = (hours: number) => (Date.now = () => real.call(Date) + hours * HOUR);
  const nextPage = () => userEvent.click(within(canvasElement).getByRole("button", { name: "Next page" }));
  const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));
  try {
    at(1);
    await nextPage();
    comeBack();
    await expect(session.spy).toHaveBeenCalledTimes(first);
    at(25);
    comeBack();
    comeBack();
    await nextPage();
    await expect(session.spy).toHaveBeenCalledTimes(first + 1);
    at(50);
    await nextPage();
    comeBack();
    await expect(session.spy).toHaveBeenCalledTimes(first + 2);
  } finally {
    Date.now = real;
  }
};

/** It asks when the page loads, and then once a day. */
export const OnceADay: Story = { play: asks(1) };

/** After a request that failed, it asks again a few minutes later, and not only the next day. */
export const AgainSoonAfterAFailure: Story = {
  play: async ({ canvasElement }) => {
    const real = Date.now;
    const at = (minutes: number) => (Date.now = () => real.call(Date) + minutes * 60_000);
    const nextPage = () => userEvent.click(within(canvasElement).getByRole("button", { name: "Next page" }));
    session.spy.mockImplementation(async () => jsonResponse(null, 503));
    try {
      at(25 * 60);
      await nextPage();
      await expect(session.spy).toHaveBeenCalledTimes(2);
      await nextPage();
      await expect(session.spy).toHaveBeenCalledTimes(2);
      session.spy.mockImplementation(async () => jsonResponse(null));
      at(25 * 60 + 6);
      await nextPage();
      await expect(session.spy).toHaveBeenCalledTimes(3);
      at(25 * 60 + 12);
      await nextPage();
      await expect(session.spy).toHaveBeenCalledTimes(3);
    } finally {
      Date.now = real;
    }
  },
};

/** Someone who signed in today isn't asked for until a day later. */
export const NotOnTheFirstDay: Story = { args: { renews: false }, play: asks(0) };
