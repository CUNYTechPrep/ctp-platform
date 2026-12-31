import { ClaimToRead } from "@/components/homework/entry-box";
import type { answeredVersion } from "@/lib/badges/claim-history";
import type { Claims, Dimension } from "@/lib/homework/entry";
import { longDay } from "@/lib/homework/weeks";

/** What the part said when it got its last answer. */
export function VersionBefore({ claims, part, by, version }: { claims: Claims; part: Dimension; by: string; version: ReturnType<typeof answeredVersion> }) {
  if (!version?.claim) return null;
  return (
    <div className="grid gap-1 border-t border-border pt-4">
      <p className="text-sm font-medium text-muted-foreground">The version before{version.at && `, from ${longDay(new Date(version.at))}`}</p>
      <ClaimToRead claims={{ ...claims, [part]: version.claim }} dimension={part} by={by} />
    </div>
  );
}
