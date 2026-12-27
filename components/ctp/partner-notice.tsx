import { Eye } from "lucide-react";
import Link from "next/link";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });

type Props = { /** Like 2027-03-01. Null when nobody knows. */ since: string | null; /** The partner works with a cohort of theirs, so they see the name. */ named: boolean };

/** Tells a fellow that an EPL partner owns the backend their key uses, and what the partner can see. Only on their own page. */
export function PartnerNotice({ since, named }: Props) {
  return (
    <p className="flex max-w-prose items-start gap-2 rounded-lg border border-border p-3 text-sm">
      <Eye aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        An EPL partner owns the model backend your key uses.{" "}
        {named ? `They can see your name and ${since ? `that you've used it since ${DAY.format(new Date(`${since}T00:00:00Z`))}` : "that you use it"}. They may also see how much everyone on the account uses together.` : "They can't see your name. They may see how much everyone on the account uses together."}{" "}
        They can&apos;t see your part of it, or anything you write.{" "}
        <Link href="/docs/token-use#when-a-partner-owns-the-backend" className="text-link underline underline-offset-4">More about it</Link>
      </span>
    </p>
  );
}
