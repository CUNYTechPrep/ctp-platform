import { CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import type { OpenPull, RedTime, RoleHelper } from "@/lib/team-badges/role-helpers";

import { Row, Rows } from "./plan-parts";

const LINK = "w-fit text-link underline underline-offset-4";
const WHEN = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });
/** "40 minutes", "3 hours", "2 days". */
export function howLong(from: Date, until: Date): string {
  const minutes = Math.max(1, Math.round((until.getTime() - from.getTime()) / 60_000));
  return minutes < 60 ? some(minutes, "minute") : minutes < 48 * 60 ? some(Math.round(minutes / 60), "hour") : some(Math.round(minutes / 1440), "day");
}

const Result = ({ green }: { green: boolean }) => (
  <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
    {green ? <CircleCheck className="size-5 text-primary" aria-hidden="true" /> : <CircleX className="size-5 text-destructive" aria-hidden="true" />}
    {green ? "Green" : "Red"}
  </span>
);

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-3">
    <h3 className="font-heading text-lg font-semibold">{title}</h3>
    {children}
  </section>
);
const None = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;

const redInWords = ({ from, fixed, own }: RedTime) => `${WHEN.format(from)}. ${fixed ? `Fixed in ${howLong(from, fixed)}` : "Still red"}.${own === null ? "" : own ? " From your team's pull request." : " Not from a pull request with your team's label."}`;

const Pulls = ({ label, of }: { label: string; of: OpenPull[] }) => (
  <Rows label={label}>
    {of.map(({ waits, own, ...pull }) => (
      <Row key={pull.number} {...pull} note={`${own ? "Your team's. " : ""}${waits[0]!.toUpperCase()}${waits.slice(1)}`} />
    ))}
  </Rows>
);

function DevOps({ helper: { url, main, since, red, latest, nextClass } }: { helper: Extract<RoleHelper, { role: "DEVOPS" }> }) {
  return (
    <>
      <p className="font-medium">{main === "unknown" ? "There's no build of main yet that the platform knows of." : main === "green" ? "Main is green now." : `Main is red now.${nextClass ? ` Get it green before class on ${WEEKDAY.format(nextClass)}.` : ""}`}</p>
      <Part title={`Times it was red since ${DAY.format(since)}`}>
        {red.length === 0 ? <None>Main didn&apos;t go red.</None> : (
          <Rows label="Times main was red">
            {red.map((time) => <Row key={time.url} url={time.url} title={time.workflow} note={redInWords(time)} end={time.fixed ? undefined : <Result green={false} />} />)}
          </Rows>
        )}
      </Part>
      {latest.length > 0 && (
        <Part title="Latest builds of main">
          <Rows label="Latest builds of main">
            {latest.map(({ workflow, passed, at, url: run }, index) => <Row key={index} url={run} title={workflow} note={WHEN.format(at)} end={<Result green={passed} />} />)}
          </Rows>
        </Part>
      )}
      <AppLink href={`${url}/actions`} className={LINK}>Every build on GitHub</AppLink>
    </>
  );
}

const ALERTS = { code: "In your code", dependencies: "In packages you use" };

function Security({ helper: { url, scan, alerts, pulls } }: { helper: Extract<RoleHelper, { role: "SECURITY" }> }) {
  return (
    <>
      <Part title="Code scanning">
        {scan ? <p>It last ran on main on {WHEN.format(scan.at)}{scan.passed ? "." : ", and the run itself failed. Look at why, because it may not have checked everything."}</p> : <None>It hasn&apos;t run on main yet. Turn it on in the repo&apos;s settings on GitHub.</None>}
      </Part>
      {alerts && (
        <Part title="Open alerts">
          {alerts.length === 0 ? <None>None are open.</None> : (
            <ul aria-label="Open alerts" className="grid divide-y divide-border">
              {alerts.map(({ kind, open, since }) => (
                <li key={kind} className="grid gap-0.5 py-3 first:pt-0 last:pb-0">
                  <span>{ALERTS[kind]}: <strong className="font-semibold">{open}</strong></span>
                  <span className="text-sm text-muted-foreground">The oldest is from {DAY.format(since)}.</span>
                </li>
              ))}
            </ul>
          )}
        </Part>
      )}
      {pulls && (
        <Part title="Open pull requests that touch shared or protected code">
          {pulls.length === 0 ? <None>None are open.</None> : <Pulls label="Open pull requests that touch shared or protected code" of={pulls} />}
        </Part>
      )}
      <AppLink href={`${url}/security`} className={LINK}>{alerts ? "What each alert says, on GitHub" : "The Security tab on GitHub"}</AppLink>
    </>
  );
}

function Platform({ helper: { url, since, open, merged } }: { helper: Extract<RoleHelper, { role: "PLATFORM" }> }) {
  return (
    <>
      <Part title="Shared code that isn't merged yet">
        {open.length === 0 ? <None>No pull request that touches shared code is open.</None> : <Pulls label="Shared code that isn't merged yet" of={open} />}
      </Part>
      <Part title={`Merged since ${DAY.format(since)}`}>
        {merged.length === 0 ? <None>Nothing changed in shared code.</None> : (
          <Rows label="Merged lately in shared code">
            {merged.map(({ at, ...pull }) => <Row key={pull.number} {...pull} note={WHEN.format(at)} />)}
          </Rows>
        )}
      </Part>
      <AppLink href={`${url}/pulls?q=${encodeURIComponent('is:pr label:"shared code"')}`} className={LINK}>All of them on GitHub</AppLink>
    </>
  );
}

/** What helps whoever has the role. Everyone on the team can open it. */
export function RoleHelp({ helper, team }: { helper: RoleHelper; /** Its id. */ team: string }) {
  const query = new URLSearchParams({ team });
  if (helper.role === "TPM") return (
    <p>
      <Link href={`/me/sprint?${query}`} className="font-medium text-link underline underline-offset-4">Your team&apos;s sprint</Link> has everything in one place. Before it starts you plan it with your team. While it&apos;s on, it shows what&apos;s done, late and blocked. <Link href={`/me/sprint/standup?${query}`} className="font-medium text-link underline underline-offset-4">Standup</Link> has a question to ask and the notes. At the end you look back together and finish it.
    </p>
  );
  return helper.role === "DEVOPS" ? <DevOps helper={helper} /> : helper.role === "SECURITY" ? <Security helper={helper} /> : <Platform helper={helper} />;
}
