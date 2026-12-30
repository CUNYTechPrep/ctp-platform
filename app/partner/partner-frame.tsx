import type { ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { MenuFrame } from "@/components/ctp/menu-frame";
import type { BackTo } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import type { PartnerPage, PartnerPart, PartnerParts } from "@/lib/ai/partner-account";

const PAGES = [
  { part: "account", path: "/partner", title: "Account" },
  { part: "fellows", path: "/partner/fellows", title: "Fellows and teams" },
  { part: "months", path: "/partner/months", title: "Past usage" },
  { part: "changes", path: "/partner/changes", title: "Changes" },
] as const satisfies readonly { part: PartnerPart; path: string; title: string }[];
export const TEAMS = "/partner/teams";
export const MODELS = "/partner/models";

/** The address of one of these pages. A partner can own more than one account, so it says which. */
export function partnerHref(part: PartnerPart, account?: string, changes?: string): string {
  const query = new URLSearchParams({ ...(account ? { account } : {}), ...(changes ? { changes } : {}) });
  return `${PAGES.find((page) => page.part === part)!.path}${query.size > 0 ? `?${query}` : ""}`;
}

/** Where the parts are that the account had when it was one page, by their id then. */
export const oldParts = (account?: string) => ({ months: partnerHref("months", account), fellows: partnerHref("fellows", account), "team-keys": partnerHref("fellows", account), changes: partnerHref("changes", account) });

/** The menu of what an EPL partner can open. The account they picked stays picked. */
export const PartnerMenu = ({ account, current, back, title, description, children }: { account?: string; back?: BackTo; current: PartnerPart | typeof TEAMS | typeof MODELS; title: string; description: string; children: ReactNode }) => (
  <MenuFrame
    label="Your AI account"
    folded="Your account and your teams"
    pages={PAGES.map(({ part, title }) => ({ url: partnerHref(part, account), title }))}
    more={[{ name: "Your projects", pages: [{ url: MODELS, title: "Your models" }, { url: TEAMS, title: "Your teams" }] }]}
    current={current === TEAMS || current === MODELS ? current : partnerHref(current, account)}
    back={back}
    title={title}
    description={description}
  >
    <div className="flex min-w-0 flex-col gap-8">{children}</div>
  </MenuFrame>
);

type Props<Part extends PartnerPart> = { page: Exclude<PartnerPage<Part>, { state: "not-theirs" }>; part: Part; title: string; description: string; children: (account: { id: string; name: string } & PartnerParts[Part]) => ReactNode };

/** One of the pages about the account they own. It has only what lib/ai/partner-account.ts lets out. */
export function PartnerFrame<Part extends PartnerPart>({ page, part, title, description, children }: Props<Part>) {
  const accounts = page.state === "ok" ? page.accounts : [];
  // With one account, the address doesn't have to say which.
  const picked = page.state === "ok" && accounts.length > 1 ? page.account.id : undefined;
  return (
    <PartnerMenu account={picked} current={part} title={title} description={description}>
      {page.state === "none" && <EmptyState title="No account yet" body="CTP hasn't connected an AI account to you. If you gave CTP a key for one, ask them to add you as its owner." />}
      {page.state === "unavailable" && <EmptyState title="Not available right now" body="We can't reach the account right now. Its limits still hold. Try again in a minute." />}
      {accounts.length > 1 && <FilterLinks label="Account" options={accounts.map((one) => ({ href: partnerHref(part, one.id), text: one.name, current: one.id === picked }))} />}
      {page.state === "ok" && children(page.account)}
    </PartnerMenu>
  );
}

export type ViewProps<Part extends PartnerPart> = Pick<Props<Part>, "page">;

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
