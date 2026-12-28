// The example in docs/platform-dashboard.md: two cards, and a view.

import { StackedDays } from "@/components/ctp/stacked-days";
import { byDay, defineFeature, list, number, sum, time } from "@/lib/platform/feature";

export default defineFeature({
  name: "Profiles",
  cards: [
    { title: "Profiles saved", load: async (read) => number(sum(await read.events("core.profile.updated"))) },
    { title: "How long profile pages take", about: "19 of 20 were faster than this.", load: async (read) => list((await read.speeds("/people")).map(({ route, slow }) => ({ name: route, value: time(slow) }))) },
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
