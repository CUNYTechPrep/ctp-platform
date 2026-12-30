import type { ReactNode } from "react";

import { PagesFrame } from "@/components/ctp/pages-frame";
import { FilterLinks } from "@/components/homework/filter-links";
import { DASHBOARD_DAYS, type DashboardDays } from "@/lib/platform/days";

export const PLATFORM = "/platform";
export type ViewLink = { slug: string; name: string };
/** Pages of the platform itself, so no file in dashboards/ can have these names. */
export const FLAGS: ViewLink = { slug: "flags", name: "Feature flags" };
export const TESTS: ViewLink = { slug: "experiments", name: "Experiments" };
const withDays = (url: string, days: DashboardDays | null) => (days === null || days === DASHBOARD_DAYS[0] ? url : `${url}?days=${days}`);

/** The general page or a feature's view, with the way to the others. */
export function PlatformFrame({ views, slug, title, description, days, children }: { /** The features with a view. */ views: readonly ViewLink[]; /** Null is the general page. */ slug: string | null; title: string; description?: string; /** Null when the page doesn't go by days. */ days: DashboardDays | null; children: ReactNode }) {
  const url = (of: string | null) => (of === null ? PLATFORM : `${PLATFORM}/${of}`);
  return (
    <PagesFrame
      label="Platform"
      pages={[{ slug: null, name: "General" }, FLAGS, TESTS, ...views].map((view) => ({ url: withDays(url(view.slug), days), title: view.name }))}
      current={withDays(url(slug), days)}
      title={title}
      description={description}
    >
      <div className="grid min-w-0 gap-8">
        {days !== null && <FilterLinks label="Last" options={DASHBOARD_DAYS.map((each) => ({ href: withDays(url(slug), each), text: `${each} days`, current: each === days }))} />}
        {children}
      </div>
    </PagesFrame>
  );
}
