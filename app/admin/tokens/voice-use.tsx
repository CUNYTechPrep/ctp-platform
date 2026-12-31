import type { ReactNode } from "react";

import { dayInWords } from "@/components/ctp/stacked-days";
import { VoiceNote, VoiceTable } from "@/components/homework/voice-table";
import type { Period } from "@/lib/ai/tokens";
import { charactersOf, costOf, creditsOf, minutesOf, type PlatformVoice } from "@/lib/ai/voice";
import { NO_NAME } from "@/lib/profiles/name";

import { number, Section, Tile } from "./used-table";

const inWords = (count: string, words: string) => (count === "Not reported" ? `${words} not reported` : `${count} ${words}`);

/** What voice used in the homework, next to the tokens and never added to them. */
export function VoiceUse({ voice: { all, tries, days, items, people }, period, everyone }: { voice: PlatformVoice; period: Period; everyone: boolean }) {
  const rowOf = <Row extends { used: PlatformVoice["all"] }>(key: string, name: string, { used }: Row, more?: string) => ({ key, name, used, more });
  return (
    <Section under title="Voice" body="The interviewer talking and listening. It isn't in the tokens above, because it counts in units of its own.">
      {all.replies + all.questions === 0 ? (
        <p className="text-muted-foreground">Nobody used voice in the last {period} days.</p>
      ) : (
        <div className="grid min-w-0 gap-6">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Tile label="Voice replies" value={number(all.replies)} more={`${inWords(charactersOf(all), "characters read")}, ${inWords(creditsOf(all), "credits")}`} />
            <Tile label="Spoken questions" value={number(all.questions)} more={`${inWords(minutesOf(all), "minutes of audio")}, ${costOf(all) === "Not reported" ? "cost not reported" : costOf(all).startsWith("less") ? `it cost ${costOf(all)}` : `about ${costOf(all)}`}`} />
          </dl>
          {tries > 0 && <p className="text-sm text-muted-foreground">{number(tries)} of these {tries === 1 ? "was a TA or an instructor" : "were TAs and instructors"} trying the interviewer.</p>}
          <Part title="Each day"><VoiceTable label="Voice for each day" first="Day" rows={days.map((day) => rowOf(day.day, dayInWords(day.day), day))} /></Part>
          <Part title="Homework"><VoiceTable label="Voice for each piece of homework" first="Homework" rows={items.map((item) => rowOf(item.itemId, item.title, item, `Week ${item.week}`))} /></Part>
          <Part title="Who used it the most">
            {people.length > 0 ? <VoiceTable label="Voice for each person" first="Name" people={false} rows={people.map((person) => rowOf(person.userId, person.name ?? NO_NAME, person))} /> : <p className="text-muted-foreground">{everyone ? "Nobody." : "No fellow you manage used it."}</p>}
          </Part>
          <VoiceNote missing={all.missing} />
        </div>
      )}
    </Section>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="grid min-w-0 gap-2">
    <h4 className="font-heading text-base font-semibold">{title}</h4>
    {children}
  </div>
);
