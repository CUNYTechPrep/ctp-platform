import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { charactersOf, costOf, creditsOf, minutesOf, type VoiceUsed } from "@/lib/ai/voice";

const number = (value: number) => value.toLocaleString("en-US");

/** What voice used, a line for each day, piece of homework or person. In units of its own, so there's no total. */
export function VoiceTable({ label, first, rows, people = true }: { label: string; first: string; rows: { key: string; name: string; more?: string; used: VoiceUsed }[]; people?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={label} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{first}</TableHead>
            {["Voice replies", "Characters read", "Credits", "Spoken questions", "Minutes of audio", "Estimated cost", ...(people ? ["People"] : [])].map((name) => <TableHead key={name} scope="col" className="text-right">{name}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ key, name, more, used }) => (
            <TableRow key={key}>
              <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                {name}
                {more && <span className="block text-sm font-normal text-muted-foreground">{more}</span>}
              </TableHead>
              {[number(used.replies), charactersOf(used), creditsOf(used), number(used.questions), minutesOf(used), costOf(used), ...(people ? [number(used.people)] : [])].map((text, column) => <TableCell key={column} className="text-right whitespace-nowrap tabular-nums">{text}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** What the units are, and what a missing number means. */
export const VoiceNote = ({ missing }: { missing: boolean }) => (
  <p className="max-w-prose text-sm text-muted-foreground">
    Credits are what ElevenLabs counts for reading a reply out loud. The cost is for turning speech into text, at list prices.
    {missing && " Not every call came back with all of its numbers. Those are left out of the sums, and “Not reported” isn't 0."}
  </p>
);
