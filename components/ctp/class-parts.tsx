import { cn } from "@/lib/utils";

/** What a class is made of, in order. From the syllabus file, so it's the same for everyone in the section. */
export const ClassParts = ({ parts, className }: { parts: readonly string[]; className?: string }) => (
  <ol className={cn("grid list-decimal gap-1 pl-6", className)}>
    {parts.map((part, index) => (
      // The same part can come twice, like project time before and after a break.
      <li key={index}>{part}</li>
    ))}
  </ol>
);
