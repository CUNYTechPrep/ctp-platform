// The example in docs/platform-dashboard.md: two cards, and a view.

import { StackedDays } from "@/components/ctp/stacked-days";
import { ABOUT_SPEEDS, byDay, defineFeature, list, number, speedRows, sum } from "@/lib/platform/feature";

export default defineFeature({
  name: "Profiles",
  cards: [
    { title: "Profiles saved", load: async (read) => number(sum(await read.events("core.profile.updated"))) },
    { title: "How long profile pages take", about: ABOUT_SPEEDS, load: async (read) => list(speedRows(await read.speeds("/people"))) },
  ],
  view: async (read) => {
    const graph = byDay(read, await read.events("core.profile."), ({ name }) => (name === "core.profile.viewed" ? "Opened" : "Saved"), ["Opened", "Saved"]);
    return (
      <section className="grid gap-3">
        <h2 className="font-heading text-xl font-semibold">Profiles opened and saved</h2>
        <StackedDays {...graph} />
      </section>
    );
  },
});
