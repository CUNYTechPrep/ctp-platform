import { useId } from "react";

import { badgeInWords, type BadgeToSee } from "@/lib/badges/badges";
import { cn } from "@/lib/utils";

/** The picture of a badge, with what it means for a screen reader and for a mouse that rests on it. The corners of the file are white, so it's cut to a circle. */
export function BadgePicture({ badge, className }: { badge: BadgeToSee; className?: string }) {
  const id = useId();
  const { alt, about } = badgeInWords(badge);
  return (
    <>
      <img src={badge.picture} alt={alt} aria-describedby={id} title={about} width={512} height={512} loading="lazy" className={cn("shrink-0 rounded-full", className)} />
      {/* Hidden, so it's only read as the picture's description. */}
      <span id={id} hidden>
        {about}
      </span>
    </>
  );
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
