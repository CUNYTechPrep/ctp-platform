import { Eye } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { MAY_READ, OWNER_IN_WORDS } from "@/lib/ai/backends";
import type { BackendNotices } from "@/lib/ai/partner-account";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });

/** What a partner sees of the use of their account. For whoever has a key on it. */
export const TOTAL = "They see how much everyone on the account uses together. When only one or two people use it, that total can show roughly what each of them used.";

type Props = { /** Like 2027-03-01. Null when nobody knows. */ since: string | null; /** The partner works with a cohort of theirs, so they see the name. */ named: boolean };

function Notice({ children, more = "More about it" }: { children: ReactNode; more?: string }) {
  return (
    <p className="flex max-w-prose items-start gap-2 rounded-lg border border-border p-3 text-sm">
      <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        {children}{" "}
        <Link href="/docs/token-use#when-someone-else-owns-the-backend" className="text-link underline underline-offset-4">{more}</Link>
      </span>
    </p>
  );
}

/** Tells someone that an EPL partner owns the backend their key uses, and what the partner can see. Only on their own page. */
export function PartnerNotice({ since, named, brief = false }: Props & { /** For the first page of the dashboard. The one about AI help has all of it. */ brief?: boolean }) {
  if (brief)
    return (
      <Notice more="What they can see">
        {OWNER_IN_WORDS.PARTNER} owns the model backend your key uses. They {named ? "can" : "can't"} see your name. They see how much everyone on it uses together, and may be able to read what you send and the answers.
      </Notice>
    );
  return (
    <Notice>
      {OWNER_IN_WORDS.PARTNER} owns the model backend your key uses.{" "}
      {named ? `They can see your name and ${since ? `that you've used it since ${DAY.format(new Date(`${since}T00:00:00Z`))}` : "that you use it"}. ` : "They can't see your name. "}{TOTAL}{" "}
      This platform doesn&apos;t show them what you write, {MAY_READ}
    </Notice>
  );
}

/** The same for a backend that someone else owns. It doesn't say who. */
function OtherNotice({ owner, brief }: { owner: "STAFF" | "OTHER"; brief: boolean }) {
  if (brief) return <Notice more="What they can see">{OWNER_IN_WORDS[owner]} owns the model backend your key uses. They may be able to read what you send and the answers.</Notice>;
  return <Notice>{OWNER_IN_WORDS[owner]} owns the model backend your key uses. This platform doesn&apos;t show them what you write, {MAY_READ}</Notice>;
}

/** Every one that's true for them. */
export function BackendNotice({ notices: { partner, staff, other }, brief = false }: { notices: BackendNotices; brief?: boolean }) {
  return (
    <>
      {partner && <PartnerNotice {...partner} brief={brief} />}
      {staff && <OtherNotice owner="STAFF" brief={brief} />}
      {other && <OtherNotice owner="OTHER" brief={brief} />}
    </>
  );
}
