/** The way to the parts of a long page, by the id of each. */
export const OnThisPage = ({ parts }: { parts: readonly (readonly [id: string, text: string])[] }) => (
  <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1">
    {parts.map(([id, text]) => (
      <a key={id} href={`#${id}`} className="text-link underline underline-offset-4">{text}</a>
    ))}
  </nav>
);
