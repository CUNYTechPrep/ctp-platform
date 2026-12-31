import Link from "next/link";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader, type BackTo } from "@/components/ctp/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { FinishedMonth } from "@/lib/ai/account-usage";
import { FORMATS, inTokens, STATUS_WORDS } from "@/lib/ai/brought";
import type { PartnerBackend, PartnerModelsPage } from "@/lib/ai/partner-models";

import { MonthList } from "../history/month-list";
import { dayInWords, MODELS, Section } from "../partner-frame";
import { DeleteBackend } from "./delete-backend";
import { Names } from "./goes-along";
import { KeyForm } from "./key-form";
import { LimitsForm } from "./limits-form";
import { ModelPicker } from "./model-picker";

const ALL_KEYS = { href: MODELS, text: "All your keys" };
const TITLE = "Your models";
const ABOUT = "Connect an AI key of your own, and pick the models that the fellows on your teams can use.";
/** Right under the bar, on every one of these pages: what's wrong with their keys. */
type Over = { over: ReactNode };
const Frame = ({ title = TITLE, about = ABOUT, back, over, children }: Over & { title?: string; about?: string; back?: BackTo; children: ReactNode }) => (
  <div>
    <PageHeader back={back} title={title} description={about} />
    {over}
    <div className="flex min-w-0 flex-col gap-8">{children}</div>
  </div>
);
const count = (value: number, one: string) => `${value} ${value === 1 ? one : `${one}s`}`;

/** Said instead of a form, so nobody types a key that has nowhere to go. */
const NotConnected = () => <EmptyState title="Not connected yet" body="CTP's classroom router can't take keys from partners yet, so there's nothing to set up here for now. CTP tells you when it can." />;
export const NotNow = ({ state, over }: Over & { state: "off" | "unavailable" }) => (
  <Frame over={over}>{state === "off" ? <NotConnected /> : <EmptyState title="Not available right now" body="We can't reach the classroom router right now, so we can't show your keys and models. Nothing about them changed. Try again in a minute." />}</Frame>
);

/** Every backend the partner brought. */
export function ModelsView({ page, over }: Over & { page: PartnerModelsPage }) {
  if (page.state !== "ok") return <NotNow state={page.state} over={over} />;
  if (page.backends.length === 0 && !page.ready) return <NotNow state="off" over={over} />;
  const connect = page.ready && <div><Button asChild><Link href={`${MODELS}/new`}>Connect an AI key</Link></Button></div>;
  if (page.backends.length === 0) return <Frame over={over}><EmptyState title="No keys yet" body="Connect a key from Anthropic, OpenAI or another provider. Then pick which of its models fellows can use." action={connect} /></Frame>;
  return (
    <Frame over={over}>
      {connect}
      <ul aria-label="Your AI keys" className="grid gap-6 md:grid-cols-2">
        {page.backends.map(({ short, name, status, host, last4, models, used }) => (
          <li key={short} className="grid min-w-0">
            <Card>
              <CardHeader>
                <CardTitle><h2 className="break-words"><Link href={`${MODELS}/${short}`} className="text-link underline underline-offset-4">{name}</Link></h2></CardTitle>
                <CardDescription className="break-words">{host}, key ending in {last4}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 text-sm">
                <div><Badge variant={status === "ready" ? "secondary" : "outline"}>{STATUS_WORDS[status].name}</Badge></div>
                <p>{STATUS_WORDS[status].about}</p>
                <p className="text-muted-foreground">{count(models.length, "model")}. This month: {inTokens(used)}.</p>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function NewBackendView({ page, over }: Over & { page: PartnerModelsPage }) {
  if (page.state !== "ok") return <NotNow state={page.state} over={over} />;
  if (!page.ready) return <NotNow state="off" over={over} />;
  return (
    <Frame over={over} back={ALL_KEYS} title="Connect an AI key" about="It goes from your browser straight to CTP's classroom router, which sends the fellows' requests to your provider.">
      <KeyForm />
    </Frame>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-medium break-words">{children}</dd></div>
);

/** One backend: its key, its models, the limits, and who has a key for it. */
export function BackendView({ backend, ready, months = [], over: trouble }: Over & { backend: PartnerBackend; ready: boolean; /** Before this one. Null without an answer. */ months?: FinishedMonth[] | null }) {
  const { short, name, status, format, address, host, extras, last4, canOffer, models, limit, ownerLimit, keyLimit, ownerKeyLimit, over, used, fellows, teams } = backend;
  const there = status !== "deleting";
  return (
    <Frame over={trouble} back={ALL_KEYS} title={name} about={STATUS_WORDS[status].about}>
      <Section id="about" title="The key">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Fact label="Status">{STATUS_WORDS[status].name}</Fact>
          <Fact label="Address">{address ?? host}</Fact>
          <Fact label="Format">{FORMATS[format]}</Fact>
          <Fact label="Key">Ends in {last4}</Fact>
          {extras.headers.length > 0 && <Fact label="Extra headers"><Names of={extras.headers} /></Fact>}
          {extras.query.length > 0 && <Fact label="Extra values in the address"><Names of={extras.query} /></Fact>}
          <Fact label="Used this month">{inTokens(used)}</Fact>
          <Fact label="Short name">{short}</Fact>
        </dl>
      </Section>
      <Section id="months" title="Past usage" body="What everyone used together in each month.">
        <MonthList months={months} />
      </Section>
      {there && (
        <>
          <Section id="models" title="Models" body="Fellows on your teams can make a key for the models you tick. If you take one away, it stops for everyone who uses it.">
            <ModelPicker key={models.map(({ model, name, limit }) => `${model} ${name} ${limit}`).join()} short={short} canOffer={canOffer} offered={models} />
          </Section>
          <Section id="limits" title="Limits" body="In tokens a month, because the platform doesn't know your prices. What goes in and what comes out both count. Set a spending limit at your provider too.">
            <LimitsForm key={`${ownerLimit} ${ownerKeyLimit}`} short={short} all={ownerLimit} each={ownerKeyLimit} />
            {(limit !== null || keyLimit !== null) && <p className="text-sm">CTP&apos;s limits: {limit === null ? "none" : inTokens(limit)} for everyone together, and {keyLimit === null ? "none" : inTokens(keyLimit)} for each key on each model. The lower one holds.</p>}
            {over && <p className="text-sm font-medium">All keys together could use more than there is. Everything still stops at the limit, so a few fellows could use it up early in the month.</p>}
          </Section>
          <Section id="fellows" title="Who has a key" body="A fellow can make one while they're on a team you're linked to, and it stops when they leave it. A team can have keys for its hosted project, until you aren't linked to it anymore. You don't see what each of them uses.">
            {teams.length > 0 && <ul aria-label="Teams with a key" className="grid gap-1 text-sm">{teams.map(({ name, since }) => <li key={name}>{name} (team), since {dayInWords(since)}</li>)}</ul>}
            {fellows.length + teams.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has one yet.</p> : fellows.length > 0 && (
              <ul aria-label="Fellows with a key" className="grid gap-1 text-sm">{fellows.map(({ name, since }) => <li key={`${name} ${since}`}>{name}, since {dayInWords(since)}</li>)}</ul>
            )}
          </Section>
          {ready && status !== "off" && (
            <Section id="replace" title="Put in another key" body="The one you have works until the new one is checked. Put in the same key again to get the newest list of models.">
              <KeyForm key={`${address} ${extras.headers.join()} ${extras.query.join()}`} replace={{ short, format, address: address ?? "", extras, waits: status === "needs_approval" }} />
            </Section>
          )}
        </>
      )}
      {status !== "off" && <Section id="delete" title="Delete" body="Deletes the key from CTP's router and stops its models for everyone. You can't undo it, or use the same short name again.">
        <DeleteBackend short={short} name={name} />
      </Section>}
    </Frame>
  );
}
