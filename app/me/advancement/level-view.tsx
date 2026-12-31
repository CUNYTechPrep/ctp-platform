import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { NotesToRead } from "@/components/advancement/notes-to-read";
import { LadderLink, RubricParts } from "@/components/advancement/rubric";
import { MovedParts } from "@/components/ctp/moved-parts";
import { TopBar } from "@/components/ctp/top-bar";
import { LEVEL_NAMES, LEVELS, levelLabel, type Level } from "@/lib/badges/badges";
import { nowAndNext } from "@/lib/badges/ladder";
import type { OwnLevel } from "@/lib/badges/own";
import { northStarNow } from "@/lib/badges/promotion-note";
import { OLD_PARTS } from "@/lib/dashboard/advancement-pages";

import { AdvancementFrame, SectionAndWeek, WhoSeesAdvancement, WriteEntry, type AdvancementFrameProps } from "./advancement-frame";

/** "You own features start to finish" goes on after a colon. */
const goesOn = (words: string) => `${words[0]!.toLowerCase()}${words.slice(1)}`;
const stopOf = (level: Level, now: Level) => (level < now ? "done" : level === now ? "here" : "ahead");

/** Which level they're at, and what the next one asks for: the same words that whoever decides goes by. */
export function LevelView({ frame, own: { top, level, ladder, accepted, notes } }: { frame: AdvancementFrameProps; own: OwnLevel }) {
  const [, next] = nowAndNext(level);
  const northStar = northStarNow(notes);
  return (
    <AdvancementFrame
      {...frame}
      top={top}
      bar={
        <TopBar
          line={{ label: "Levels", steps: LEVELS.map((one) => ({ text: levelLabel(one), is: stopOf(one, level) })) }}
          facts={<SectionAndWeek top={top} />}
          title={`You're at ${levelLabel(level)}, ${LEVEL_NAMES[level].name}.`}
          lead={next && { word: "Next", text: `${levelLabel(next.level)} is ${LEVEL_NAMES[next.level].name}: ${goesOn(LEVEL_NAMES[next.level].about)}.` }}
          note="Your instructor or the CTP staff of your track read your entries after each sprint's demo and decide."
          actions={top.entry && <WriteEntry entry={top.entry} size="lg" />}
        />
      }
    >
      <MovedParts parts={OLD_PARTS} />
      {ladder && (
        <AdvancementCard id="what-levels-ask" title={`What ${levelLabel(next?.level ?? level)} asks for`} end={<LadderLink />} main wide>
          <RubricParts level={level} accepted={accepted} heading="h3" />
          <p className="text-sm text-muted-foreground">
            It counts the claims that were accepted as evidence this semester, for any level.{" "}
            <Link href="/me/advancement/evidence" className="text-link underline underline-offset-4">
              Your claims, and what was said about them
            </Link>
          </p>
        </AdvancementCard>
      )}
      {notes.length > 0 && (
        <AdvancementCard id="notes" title="After each sprint">
          <NotesToRead notes={notes} />
        </AdvancementCard>
      )}
      {northStar !== null && (
        <AdvancementCard id="north-star" title="Your North Star">
          <p className="wrap-anywhere">{northStar}</p>
        </AdvancementCard>
      )}
      <WhoSeesAdvancement />
    </AdvancementFrame>
  );
}
