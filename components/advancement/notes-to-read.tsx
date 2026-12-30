import { More } from "@/components/advancement/card";
import type { PromotionNote } from "@/lib/badges/promotion-note";
import { weeksInWords } from "@/lib/team-badges/board";

const Note = ({ sprint, weeks, text, northStar }: PromotionNote) => (
  <article aria-label={`After Sprint ${sprint}`} className="grid min-w-0 gap-1">
    <h3 className="font-heading text-lg font-semibold">
      After Sprint {sprint}, {weeksInWords(weeks)}
    </h3>
    <p className="max-w-prose wrap-anywhere whitespace-pre-wrap">{text}</p>
    {northStar && (
      <p className="max-w-prose wrap-anywhere">
        <strong className="font-semibold">Your North Star:</strong> {northStar}
      </p>
    )}
  </article>
);

/** The notes after each promotion call: the newest, and the ones before it folded away. */
export function NotesToRead({ notes: [newest, ...older] }: { notes: PromotionNote[] }) {
  if (!newest) return null;
  return (
    <>
      <Note {...newest} />
      {older.length > 0 && (
        <More text={older.length === 1 ? "Read the one before" : `Read the ${older.length} before`}>
          {older.map((note) => (
            <Note key={`${note.semesterId} ${note.sprint}`} {...note} />
          ))}
        </More>
      )}
    </>
  );
}
