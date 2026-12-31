import type { ReactNode } from "react";

import { FilterLinks } from "@/components/homework/filter-links";
import type { PartnerPart } from "@/lib/ai/partner-account";
import { DASHBOARD } from "@/lib/auth/redirect";

export const MODELS = "/partner/models";
const PATHS: Record<PartnerPart, string> = { dashboard: DASHBOARD, history: "/partner/history", limit: "/partner/limit" };

/** The address of one of these pages. A partner can own more than one account, so it says which. */
export function partnerHref(part: PartnerPart, account?: string, changes?: string): string {
  const query = new URLSearchParams({ ...(account ? { account } : {}), ...(changes ? { changes } : {}) });
  return `${PATHS[part]}${query.size > 0 ? `?${query}` : ""}`;
}

/** Which of their accounts a page is about. Nothing for someone with one. */
export const PickAccount = ({ part, accounts, picked }: { part: PartnerPart; accounts: readonly { id: string; name: string }[]; picked: string }) =>
  accounts.length > 1 && <FilterLinks label="Account" options={accounts.map(({ id, name }) => ({ href: partnerHref(part, id), text: name, current: id === picked }))} />;

export const Section = ({ id, title, body, children }: { id: string; title: string; body?: ReactNode; children: ReactNode }) => (
  <section aria-labelledby={id} className="grid min-w-0 gap-3">
    <div>
      <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
      {body && <p className="max-w-prose text-muted-foreground">{body}</p>}
    </div>
    {children}
  </section>
);

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });
export const dayInWords = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));
