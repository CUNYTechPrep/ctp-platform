import Link from "next/link";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { HOMEWORK_FEATURES, TOKEN_FEATURES, total, type HomeworkTokens } from "@/lib/ai/tokens";

const number = (value: number) => Math.round(value).toLocaleString("en-US");

function Rows({ items, fellows = false }: { items: HomeworkTokens[]; /** How many fellows it was, and the average. */ fellows?: boolean }) {
  const shown = HOMEWORK_FEATURES.filter((feature) => items.some(({ features }) => features[feature]));
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Tokens for each piece of homework" tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Homework</TableHead>
            {shown.map((feature) => <TableHead key={feature} scope="col" className="text-right">{TOKEN_FEATURES[feature]}</TableHead>)}
            <TableHead scope="col" className="text-right">Total</TableHead>
            {fellows && <TableHead scope="col" className="text-right">Fellows</TableHead>}
            {fellows && <TableHead scope="col" className="text-right">For each fellow</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map(({ itemId, title, week, used, features }) => (
            <TableRow key={itemId}>
              <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                {title}
                <span className="block text-sm font-normal text-muted-foreground">Week {week}</span>
              </TableHead>
              {shown.map((feature) => <TableCell key={feature} className="text-right tabular-nums">{number(features[feature] ?? 0)}</TableCell>)}
              <TableCell className="text-right font-medium tabular-nums">{number(total(used))}</TableCell>
              {fellows && <TableCell className="text-right tabular-nums">{used.people}</TableCell>}
              {fellows && <TableCell className="text-right tabular-nums">{number(total(used) / used.people)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** For a fellow: their own numbers, and nobody else's. */
export function OwnTokens({ items }: { items: HomeworkTokens[] }) {
  const all = items.reduce((sum, { used }) => sum + total(used), 0);
  return (
    <section aria-labelledby="own-tokens" className="mt-12 grid min-w-0 gap-3">
      <div>
        <h2 id="own-tokens" className="font-heading text-xl font-semibold">Your tokens</h2>
        <p className="max-w-prose text-muted-foreground">
          You used {number(all)} tokens of Claude&apos;s help so far. Tokens are the pieces of words that Claude read and wrote for you. Your{" "}
          <Link href="/docs/ai-limits" className="text-link underline underline-offset-4">daily limits</Link> don&apos;t count them. Staff can see how many you used.
        </p>
      </div>
      <Rows items={items} />
    </section>
  );
}

/** For instructors: what fellows used of Claude's help on each piece of homework. */
export function TokenTable({ items }: { items: HomeworkTokens[] }) {
  const all = items.reduce((sum, { used }) => sum + total(used), 0);
  return (
    <section aria-labelledby="token-use" className="mt-12 grid min-w-0 gap-3">
      <div>
        <h2 id="token-use" className="font-heading text-xl font-semibold">Tokens used</h2>
        <p className="text-muted-foreground">
          {items.length === 0
            ? "No fellow got a reply from Claude yet. What they use shows up here."
            : `Fellows in all sections used ${number(all)} tokens of Claude's help so far. Only instructors see this.`}
        </p>
      </div>
      {items.length > 0 && <Rows items={items} fellows />}
    </section>
  );
}
