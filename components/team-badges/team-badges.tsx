import type { EarnedBadge } from "@/lib/team-badges/board";
import type { TeamBadgeKind, TeamBadgeSet } from "@/lib/team-badges/sets";
import { cn } from "@/lib/utils";

const SIZES = { sm: "size-12", md: "size-20", lg: "size-28" };
type Size = keyof typeof SIZES;

/** A team badge with its week in words, because one picture serves every week. The corners of the file are white, so it's cut to a circle. */
function Earned({ picture, name, words, size }: { picture: string; name: string; words: string; size: Size }) {
  return (
    <li className={cn("grid justify-items-center gap-1 text-center font-medium", size === "lg" ? "text-2xl" : "text-sm")}>
      <img src={picture} alt={`${name} badge`} width={512} height={512} className={cn("shrink-0 rounded-full", SIZES[size])} />
      <span>{words}</span>
    </li>
  );
}

/** One kind of badge, a picture for each week. */
export function KindOfBadge({ kind, badges, label, size = "md" }: { kind: TeamBadgeKind; badges: readonly EarnedBadge[]; /** What the list is, for a screen reader. */ label: string; size?: Size }) {
  return (
    <ul aria-label={label} className={cn("flex flex-wrap", size === "sm" ? "gap-3" : "gap-5")}>
      {badges.filter(({ badge }) => badge === kind.id).map(({ week }) => <Earned key={week} picture={kind.picture} name={kind.name} words={`Week ${week}`} size={size} />)}
    </ul>
  );
}

/** Every badge of one sprint in one row, whatever it's for. */
export function BadgeRow({ set, badges, label, size = "sm" }: { set: TeamBadgeSet; badges: readonly EarnedBadge[]; label: string; size?: Size }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-3">
      {set.kinds.flatMap((kind) => badges.filter(({ badge }) => badge === kind.id).map(({ week }) => <Earned key={`${kind.id} ${week}`} picture={kind.picture} name={kind.name} words={`Week ${week}`} size={size} />))}
    </ul>
  );
}

export function Streak({ kind, weeks, size = "sm" }: { kind: TeamBadgeKind; weeks: number; /** Large says what it's for, where no title above does. */ size?: "sm" | "lg" }) {
  if (!kind.streak || weeks < 2) return null;
  return (
    <p className={cn("flex items-center gap-2 font-medium", size === "lg" ? "text-2xl" : "text-sm")}>
      <img src={kind.streak} alt="" width={512} height={512} className={cn("shrink-0 rounded-full", size === "lg" ? "size-14" : "size-9")} />
      {size === "lg" && `${kind.name}, `}{weeks} weeks in a row
    </p>
  );
}

/** Everything a team has, by kind. A kind without any isn't there. */
export function AllBadges({ set, team, badges, streak, size, as: Heading = "h3" }: { set: TeamBadgeSet; team: string; badges: readonly EarnedBadge[]; streak: number; size?: Size; as?: "h3" | "h4" }) {
  return set.kinds
    .filter((kind) => badges.some(({ badge }) => badge === kind.id))
    .map((kind) => (
      <div key={kind.id} className="grid gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Heading className="font-semibold">{kind.plural}</Heading>
          <Streak kind={kind} weeks={streak} />
        </div>
        <KindOfBadge kind={kind} badges={badges} label={`${kind.plural} of ${team}`} size={size} />
      </div>
    ));
}
