import { EmptyState } from "@/components/ctp/empty-state";
import { dayInWords, PartLegend, StackedDays } from "@/components/ctp/stacked-days";
import { TOKEN_FEATURES, total, type Period, type PlatformTokens } from "@/lib/ai/tokens";
import type { PlatformVoice } from "@/lib/ai/voice";
import { NO_NAME } from "@/lib/profiles/name";

import { CACHE_NOTE, cachedShare, KINDS, number, PeriodLinks, Section, Tile, UsedTable } from "./used-table";
import { VoiceUse } from "./voice-use";

/** Every day with something in it, the newest first. */
const DaysTable = ({ days }: { days: PlatformTokens["days"] }) => (
  <UsedTable label="Tokens for each day" first="Day" bars={false} rows={days.filter(({ used }) => used.requests > 0).reverse().map(({ day, used, features }) => ({ key: day, name: dayInWords(day), used, features }))} />
);

/** What the help from Claude in the homework used. */
export function HomeworkUseView({ tokens: { all, days, features, items, people }, voice, period, all: everyone = true }: { tokens: PlatformTokens; voice: PlatformVoice; period: Period; /** Whether the people are from everyone, and not only the ones the reader manages. */ all?: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <PeriodLinks period={period} href={(count) => `/admin/tokens/homework?days=${count}`} />
      {all.requests === 0 ? (
        <EmptyState title="Nothing used yet" body={`Nobody got a reply from Claude in the last ${period} days.`} />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Tile label="Tokens" value={number(total(all))} more={`${number(all.tokensIn)} in, ${number(all.tokensOut)} out`} />
            <Tile label="Read from cache" value={cachedShare(all) ?? "Not reported"} more={all.tokensCached === null ? undefined : `${number(all.tokensCached)} of the ${number(all.cachedOf)} tokens in that came with a count`} />
            <Tile label="Requests" value={number(all.requests)} />
            <Tile label="Tokens a request" value={number(total(all) / all.requests)} />
            <Tile label="People" value={number(all.people)} more={`${number(total(all) / all.people)} tokens each`} />
          </dl>
          <Section title="Each day" body="Tokens in and out together, by the day in New York.">
            <StackedDays parts={KINDS} days={days.map(({ day, features }) => ({ day, values: features }))} table={<DaysTable days={days} />} />
          </Section>
          <Section title="What it was for">
            <UsedTable label="Tokens for each kind of help" first="Kind of help" rows={features.map(({ feature, used }) => ({ key: feature, name: TOKEN_FEATURES[feature], used }))} />
          </Section>
          <Section title="Homework">
            <PartLegend parts={KINDS} shown={features.map(({ feature }) => feature)} />
            <UsedTable label="Tokens for each piece of homework" first="Homework" rows={items.map(({ itemId, title, week, used, features }) => ({ key: itemId, name: title, more: `Week ${week}`, used, features }))} />
          </Section>
          <Section title="Who used the most" body={`Up to ten ${everyone ? "people" : "of the fellows you manage"}. Using a lot isn't wrong, and the daily limits still hold.`}>
            {people.length > 0 ? <UsedTable label="Tokens for each person" first="Name" people={false} rows={people.map(({ userId, name, used }) => ({ key: userId, name: name ?? NO_NAME, used }))} /> : <p className="text-muted-foreground">No fellow you manage used any.</p>}
          </Section>
          <p className="text-sm text-muted-foreground">{CACHE_NOTE} Claude reports both numbers with each reply. &ldquo;Not reported&rdquo; is a reply without them, like every older one, and the share leaves those out.</p>
          <p className="text-sm text-muted-foreground">A message that got no answer isn&apos;t saved, so its tokens are missing here. The bill from the provider can be a little higher.</p>
        </>
      )}
      <VoiceUse voice={voice} period={period} everyone={everyone} />
    </div>
  );
}
