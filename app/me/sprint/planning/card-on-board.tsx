"use client";

import { AlertTriangle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Card } from "@/lib/brainstorm/board";
import { LIVE_NAME } from "@/lib/team-plan/live";
import { SIZES } from "@/lib/team-plan/sizes";
import { cn } from "@/lib/utils";

/** One card. It can be dragged, or picked up with its button and put down with another. */
export function CardOnBoard({ id, card, moving, busy, onMove, onOpen, onDrag }: { /** Of its button to move it. */ id: string; card: Card; /** It's the one that's picked up. */ moving: boolean; busy: boolean; onMove: () => void; onOpen: () => void; onDrag: (on: boolean) => void }) {
  const { title, url, number, size, type, carried, changes, blockedBy, clash, closes } = card;
  return (
    <li
      draggable={!busy}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", title);
        event.dataTransfer.effectAllowed = "move";
        onDrag(true);
      }}
      onDragEnd={() => onDrag(false)}
      className={cn("grid min-w-0 cursor-grab content-start gap-2 rounded-lg border bg-card p-3 text-card-foreground shadow-xs", url ? "border-border" : "border-dashed border-foreground/50", moving && "outline-2 outline-ring", closes && "opacity-70")}
    >
      <p className={cn("flex items-start gap-1.5 font-medium", closes && "line-through")}>
        {clash && <AlertTriangle role="img" aria-label="Can't be done in time" className="mt-1 size-4 shrink-0 text-chart-2" />}
        <span className="min-w-0 wrap-anywhere">{url ? <a href={url} target="_blank" rel="noreferrer" draggable={false} className="text-link underline underline-offset-4">{title}<span className="sr-only">, in a new tab</span></a> : title}</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {card.live && <Badge variant="secondary">{LIVE_NAME}</Badge>}
        {carried !== null && <Badge variant="secondary">Carried over from Sprint {carried}</Badge>}
        <Badge variant="outline">{size ? SIZES[size].name : "No size"}</Badge>
        {type && type !== "type: feature" && <Badge variant="outline">{type.slice("type: ".length)}</Badge>}
        {!url && <Badge variant="outline">New</Badge>}
      </div>
      {card.with.length > 0 && <p className="text-sm text-muted-foreground">With {new Intl.ListFormat("en").format(card.with)}</p>}
      {blockedBy.length > 0 && <p className="text-sm wrap-anywhere text-muted-foreground">Waits for {blockedBy.map((by) => by.title).join(", ")}</p>}
      {changes.length > 0 && <p className="text-sm wrap-anywhere">Not on GitHub yet: {changes.join(". ")}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button id={id} type="button" size="sm" variant="outline" aria-pressed={moving} disabled={busy} onClick={onMove}>Move<span className="sr-only"> {title}{number !== null && ` #${number}`}</span></Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onOpen}>Change<span className="sr-only"> {title}{number !== null && ` #${number}`}</span></Button>
      </div>
    </li>
  );
}
