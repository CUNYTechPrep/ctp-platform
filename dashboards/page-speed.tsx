// How long pages take in people's browsers (docs/observability.md). The slowest ones are on the general page too.

import { DashboardCards } from "@/components/ctp/dashboard-card";
import type { Measure } from "@/lib/observability/page-speed";
import { ABOUT_SPEEDS, defineFeature, slowestFirst, speeds } from "@/lib/platform/feature";

const PARTS: { measure: Measure; title: string; about: string }[] = [
  { measure: "firstContent", title: "First content", about: "Until the first text or picture showed. Browsers call it First Contentful Paint." },
  { measure: "mainContent", title: "Main content", about: "Until the biggest text or picture showed. Browsers call it Largest Contentful Paint." },
  { measure: "response", title: "After a click", about: "Until the screen changed after a click, a tap or a key. Each visit counts once, with about its slowest one. Browsers call it Interaction to Next Paint." },
];

export default defineFeature({
  name: "Page speed",
  view: async (read) => {
    const cards = await Promise.all(PARTS.map(async ({ measure, title, about }) => ({ title, about, result: { state: "ok" as const, sample: false, value: speeds(slowestFirst(await read.browserSpeeds(measure)), "Not enough pages measured yet.") } })));
    return (
      <section className="grid gap-4">
        <div className="max-w-prose space-y-2 text-muted-foreground">
          <h2 className="font-heading text-xl font-semibold text-foreground">How long pages take in the browser</h2>
          <p>{ABOUT_SPEEDS}</p>
          <p>It counts a page that the browser loads from the start, like from a link in a message, and not one that someone opens from a page here.</p>
        </div>
        <DashboardCards cards={cards} />
      </section>
    );
  },
});
