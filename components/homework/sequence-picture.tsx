import type { Diagram } from "@/lib/homework/diagram";
import { cn } from "@/lib/utils";

type Picked = { type: "taker" | "arrow"; id: string };

/** The pointed end of an arrow. */
const Head = ({ left }: { left: boolean }) => (
  <svg viewBox="0 0 10 12" className={cn("absolute top-1/2 h-3 w-2.5 -translate-y-1/2 fill-foreground", left ? "left-0" : "right-0")}>
    <path d={left ? "M10 0 0 6l10 6z" : "M0 0l10 6-10 6z"} />
  </svg>
);

/**
 * A sequence diagram: who takes part across the top, and arrows in order below. A grid with two columns for each
 * of them, so an arrow starts and ends in the middle of a box, and a long label makes its row taller.
 * Screen readers get SequenceInWords, and with `onPick` a click picks something, which the lists next to it do too.
 */
export function SequencePicture({ diagram: { nodes, edges }, picked, onPick }: { diagram: Diagram; picked?: Picked | null; onPick?: (picked: Picked) => void }) {
  if (nodes.length === 0) return <p aria-hidden="true" className="p-4 text-sm text-muted-foreground">Nothing drawn yet.</p>;
  const place = new Map(nodes.map(({ id }, at) => [id, at]));
  const isPicked = (type: Picked["type"], id: string) => picked?.type === type && picked.id === id;
  const pick = (type: Picked["type"], id: string) => onPick && { onClick: () => onPick({ type, id }) };
  return (
    // The last column is room for an arrow that goes back to the last one.
    <div aria-hidden="true" className="grid w-full p-3 text-sm" style={{ gridTemplateColumns: `repeat(${nodes.length * 2}, minmax(4.75rem, 1fr)) 3rem`, minWidth: `${nodes.length * 9.5 + 3}rem` }}>
      {nodes.map(({ id, data }, at) => (
        <div key={id} className="sticky top-0 z-10 flex items-end bg-background px-1.5 pb-0" style={{ gridColumn: `${at * 2 + 1} / span 2`, gridRow: 1 }}>
          <div {...pick("taker", id)} className={cn("w-full rounded-md border border-border bg-card px-2 py-1.5 text-center font-semibold break-words text-card-foreground", onPick && "cursor-pointer", isPicked("taker", id) && "border-primary ring-2 ring-primary")}>
            {data.label}
          </div>
        </div>
      ))}
      {nodes.map(({ id }, at) => (
        <div key={id} className="border-l border-dashed border-muted-foreground" style={{ gridColumn: `${at * 2 + 2}`, gridRow: `2 / span ${edges.length + 1}` }} />
      ))}
      {edges.map(({ id, source, target, label, reply }, at) => {
        const [from, to] = [place.get(source) ?? 0, place.get(target) ?? 0];
        const itself = from === to;
        const words = (
          <span className="bg-background px-1 break-words">
            <span className="font-semibold text-muted-foreground">{at + 1}.</span> {label}
          </span>
        );
        const line = cn("border-foreground", reply && "border-dashed");
        return (
          <div
            key={id}
            {...pick("arrow", id)}
            className={cn("z-1 min-w-0 rounded-sm pt-3", onPick && "cursor-pointer", isPicked("arrow", id) && "ring-2 ring-primary")}
            style={{ gridRow: at + 2, gridColumn: itself ? `${from * 2 + 2} / span 2` : `${Math.min(from, to) * 2 + 2} / ${Math.max(from, to) * 2 + 2}` }}
          >
            {itself ? (
              <div className="flex items-center gap-1">
                <div className={cn("relative h-6 w-6 shrink-0 rounded-r-md border-t-2 border-r-2 border-b-2", line)}>
                  <span className="absolute bottom-[-7px] left-0 h-3 w-2.5">
                    <Head left />
                  </span>
                </div>
                <div className="min-w-0">{words}</div>
              </div>
            ) : (
              <>
                <div className="px-3 text-center">{words}</div>
                <div className="relative h-3">
                  <div className={cn("absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2", line)} />
                  <Head left={to < from} />
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="h-6" style={{ gridRow: edges.length + 2, gridColumn: 1 }} />
    </div>
  );
}
