/** Plain text where `backticks` mark code. Hints and chat replies come as text, and nothing else in them is formatted. */
export function InlineCode({ children }: { children: string }) {
  return children.split(/`([^`\n]+)`/).map((part, index) =>
    index % 2 === 1 ? (
      <code key={index} className="rounded border border-current/30 px-1 font-mono text-[0.9em]">
        {part}
      </code>
    ) : (
      part
    ),
  );
}
