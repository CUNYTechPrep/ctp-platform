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
