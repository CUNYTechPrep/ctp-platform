import type { Extras } from "@/lib/ai/brought";

/** Each name in a box of its own, so one that's called "none", or that reads like two, can't be mistaken. */
export const Names = ({ of }: { of: readonly string[] }) => (
  <ul className="flex flex-wrap gap-1.5">
    {of.map((name) => (
      <li key={name} className="rounded border border-border px-1.5 font-mono text-sm break-all">{name}</li>
    ))}
  </ul>
);

/** For staff: only the names. A header or a value in the address can send a request on to somewhere else, so they look at them too. */
export const GoesAlong = ({ extras: { headers, query } }: { extras: Extras }) => (
  <>
    {headers.length === 0 ? <p>No extra headers.</p> : <div className="grid gap-1"><p>Extra headers:</p><Names of={headers} /></div>}
    {query.length === 0 ? <p>No extra values in the address.</p> : <div className="grid gap-1"><p>Extra values in the address:</p><Names of={query} /></div>}
  </>
);
