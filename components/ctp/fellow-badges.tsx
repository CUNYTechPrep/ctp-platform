import type { BadgeToSee } from "@/lib/badges/badges";
import { cn } from "@/lib/utils";

/** The picture of a badge. It says nothing to a screen reader, because the name is always next to it. The corners of the file are white, so it's cut to a circle. */
export function BadgePicture({ badge, className }: { badge: BadgeToSee; className?: string }) {
  return <img src={badge.picture} alt="" width={512} height={512} loading="lazy" className={cn("shrink-0 rounded-full", className)} />;
}

/** The badges someone has, in the order given. A hidden one says so, for its owner. */
export function FellowBadges({ badges, size = "large", className }: { badges: BadgeToSee[]; size?: "small" | "large"; className?: string }) {
  if (badges.length === 0) return null;
  const large = size === "large";
  return (
    <ul aria-label="Badges" className={cn("flex flex-wrap", large ? "gap-5" : "gap-3", className)}>
      {badges.map((badge) => (
        <li key={badge.kind} className={cn("flex items-center", large ? "w-24 flex-col gap-1 text-center text-sm font-medium" : "gap-1.5 text-sm")}>
          <BadgePicture badge={badge} className={large ? "size-20" : "size-7"} />
          <span>{badge.label}</span>
          {badge.shown ? null : <span className="text-xs font-normal text-muted-foreground">Only you see this</span>}
        </li>
      ))}
    </ul>
  );
}
