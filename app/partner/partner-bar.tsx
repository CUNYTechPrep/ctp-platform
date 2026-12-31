import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { TopBar } from "@/components/ctp/top-bar";
import { Button } from "@/components/ui/button";
import { limitInWords, monthOf } from "@/lib/ai/limit-words";
import type { PartnerMonth } from "@/lib/ai/partner-account";

import { partnerHref } from "./partner-frame";

type Account = { id: string; name: string } & PartnerMonth;

export const limitButton = ({ ownLimit }: Pick<PartnerMonth, "ownLimit">) => (ownLimit === null ? "Set your limit" : "Change your limit");

/** The top of the dashboard of someone who's only an EPL partner: how much of the limit is used, and the way to change it. */
export function PartnerBar({ account, now, who }: { account: Account; now: Date; /** Who sees the page. */ who?: ReactNode }) {
  const { title, next, note, stopped } = limitInWords(account, now);
  return (
    <TopBar
      name={`Your AI account, ${account.name}`}
      facts={monthOf(now)}
      title={title}
      trouble={stopped}
      lead={{ word: "Next", text: next }}
      note={<div className="grid gap-1">{note && <p>{note}</p>}{who}</div>}
      actions={<Button asChild size="lg"><Link href={partnerHref("limit", account.id)}>{limitButton(account)} <ArrowRight aria-hidden="true" /></Link></Button>}
    />
  );
}
