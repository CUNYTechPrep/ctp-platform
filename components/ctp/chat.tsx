import { Sparkles } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** How a turn in a chat looks. Theirs is on the right, and everyone else's on the left. */
export const BUBBLE = {
  you: "ml-auto rounded-2xl rounded-br-sm bg-primary p-3 text-primary-foreground",
  them: "mr-auto rounded-2xl rounded-bl-sm bg-muted p-3 text-foreground",
} as const;

/** One turn. The name says who it's from, because the side and the colour can't be heard. */
export function ChatBubble({ from, name, children, className }: { from: keyof typeof BUBBLE; /** "You", "Interviewer" */ name: string; children: ReactNode; className?: string }) {
  return (
    <li className={cn("grid max-w-[min(85%,65ch)] min-w-0 gap-1 wrap-anywhere", BUBBLE[from], className)}>
      <span className="text-xs font-semibold">{name}</span>
      {children}
    </li>
  );
}

/** The AI beside the work, on the right. On a phone it's under it. What it suggests is a card with buttons, and nothing changes until someone presses one. */
export function ChatPanel({ title, note, children, footer, className }: { /** "AI chat" */ title: string; /** What it is and what it isn't, like that it can be wrong. */ note?: ReactNode; /** Its turns. */ children: ReactNode; /** The box to write in. */ footer?: ReactNode; className?: string }) {
  return (
    <aside aria-label={title} className={cn("flex min-w-0 flex-col gap-3.5 rounded-2xl border border-border bg-sidebar p-4 lg:w-80 lg:shrink-0", className)}>
      <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
        <Sparkles className="size-5 shrink-0 text-primary" aria-hidden="true" />
        {title}
      </h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <div className="grid min-w-0 content-start gap-3 lg:flex-1">{children}</div>
      {footer}
    </aside>
  );
}

/** One thing the AI suggests, with a button for each answer. */
export const Suggests = ({ children, actions }: { children: ReactNode; /** At most two: to do it, and to leave it. */ actions: ReactNode }) => (
  <div className="grid gap-2.5 rounded-2xl rounded-tl-sm border border-border bg-card p-3.5 text-card-foreground">
    <div className="min-w-0 wrap-anywhere">{children}</div>
    <div className="flex flex-wrap gap-2">{actions}</div>
  </div>
);
