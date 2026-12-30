import { GoesAlong } from "@/app/partner/models/goes-along";
import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { EmptyState } from "@/components/ctp/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FORMATS, inTokens, STATUS_WORDS, type BroughtStatus } from "@/lib/ai/brought";
import { FOR_STAFF } from "@/lib/ai/brought-trouble";
import type { StaffBackend, StaffBackendsPage } from "@/lib/ai/partner-backends-staff";

import { AskChange, SetLimits, StopLost } from "./change-backend";

const count = (value: number, one: string) => `${value} ${value === 1 ? one : `${one}s`}`;
const most = (value: number | null) => (value === null ? "none" : inTokens(value));
/** The same states in words for staff. */
const ABOUT: Record<BroughtStatus, string> = { ...STATUS_WORDS, ready: "Fellows on the partner's teams can make a key for it.", no_models: "The partner hasn't picked any models yet.", needs_approval: "Look at the address and what goes along with it. The fellows' prompts go there once you approve it, and nobody can use it until then.", off: "CTP turned it off, so nobody can use it.", deleting: "Nobody can use it anymore, but its key isn't deleted from the router yet.", deleted: "Its key is deleted." };

function Backend({ backend }: { backend: StaffBackend }) {
  const { short, name, owner, ownerLeft, waits, status, format, address, host, extras, setup, last4, models, limit, ownerLimit, keyLimit, ownerKeyLimit, used, keys, over } = backend;
  return (
    <Card>
      <CardHeader>
        <CardTitle><h3 className="break-words">{name}</h3></CardTitle>
        <CardDescription className="break-words">Owned by {owner}. {FORMATS[format]} format, key ending in {last4}.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <div className="grid gap-1">
          <div><Badge variant={status === "ready" ? "secondary" : "outline"}>{status === "needs_approval" ? "Needs approval" : STATUS_WORDS[status].name}</Badge></div>
          <p>{ABOUT[status]}</p>
          <p className="break-all">Address: {address ?? host}</p>
          {setup !== null && (status === "needs_approval" || extras.headers.length + extras.query.length > 0) && <GoesAlong extras={extras} />}
          {status === "needs_approval" && setup === null && address === null && <p className="font-medium">This address can&apos;t be approved. Ask the partner to put in the key again, with an ordinary address.</p>}
          {status === "needs_approval" && setup === null && address !== null && <p className="font-medium">The classroom router doesn&apos;t say what goes along with each request, so you can&apos;t approve it yet. It needs an update first.</p>}
          {ownerLeft && <p className="font-medium">The owner isn&apos;t an EPL partner here anymore. You can delete it, with its key.</p>}
          {waits && <p className="font-medium">CTP set limits for another backend of this partner. Set the limits here too, so the partner can pick models.</p>}
        </div>
        <div className="grid gap-1">
          <p>Used this month: {inTokens(used)}. {count(keys, "working key")}.</p>
          <p>CTP&apos;s limits: {most(limit)} for everyone together, {most(keyLimit)} for each key on each model.</p>
          <p>The partner&apos;s limits: {most(ownerLimit)}, and {most(ownerKeyLimit)}. The lower one holds.</p>
          {over && <p className="font-medium">All keys together could use more than there is. Everything still stops at the limit.</p>}
        </div>
        {models.length > 0 && (
          <ul aria-label={`Models of ${name}`} className="divide-y divide-border rounded-lg border border-border">
            {models.map((model) => (
              <li key={model.name} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0"><p className="font-medium break-all">{short}/{model.name}</p><p className="break-all text-muted-foreground">{model.model}. {count(model.keys, "key")}{model.limit === null ? "" : `, ${inTokens(model.limit)} a month`}</p></div>
                {status !== "deleting" && <AskChange name={model.name} title={`Take ${model.name} away?`} body={`It stops working for ${count(model.keys, "key")}. The partner can offer it again, so talk to them too.`} doIt="Take away" doing="Taking it away..." done={`${model.name} is gone`} why="needed" change={{ do: "remove_model", short, model: model.name }} />}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {status === "needs_approval" && setup !== null && <AskChange name={name} title={`Approve ${host}?`} body={<div className="grid gap-2"><p>Whatever fellows write to these models goes to this address. Only approve it when you know whose it is, and what each extra is for. You see their names, and nobody here sees their values.</p><p className="break-all">Address: {address ?? host}</p><GoesAlong extras={extras} /><p>If any of it changes, it waits for you again, unless the new address is Anthropic&apos;s, OpenAI&apos;s or OpenRouter&apos;s.</p></div>} doIt="Approve" doing="Approving..." done={`${host} is approved`} why="optional" quiet button change={{ do: "approve", short, host, setup }} />}
          {status !== "deleting" && <SetLimits short={short} name={name} all={limit} each={keyLimit} waits={waits} />}
          {status === "off" && <AskChange name={name} title={`Turn ${name} on?`} body="Every key for it works again, up to its limits." doIt="Turn on" doing="Turning it on..." done={`${name} is on`} why="optional" quiet button change={{ do: "state", short, on: true }} />}
          {status !== "off" && status !== "deleting" && <AskChange name={name} title={`Turn ${name} off?`} body={`${count(keys, "key")} for it ${keys === 1 ? "stops" : "stop"} working at once. You can turn it on again, and the partner can't.`} doIt="Turn off" doing="Turning it off..." done={`${name} is off`} why="needed" button change={{ do: "state", short, on: false }} />}
          {(ownerLeft || status === "off" || status === "deleting") && <AskChange name={name} title={`Delete ${name}?`} body="Its key is deleted from the router, and its models stop for everyone. You can't undo this." doIt="Delete" doing="Deleting..." done={`${name} is deleted`} why="needed" button change={{ do: "delete", short }} />}
        </div>
      </CardContent>
    </Card>
  );
}

/** Every backend that a partner brought, the ones that wait for an approval first. */
export const PartnerBackendsView = ({ page }: { page: StaffBackendsPage }) => (
  <section aria-labelledby="partners" className="grid min-w-0 gap-4">
    <div>
      <h2 id="partners" className="scroll-mt-20 font-heading text-xl font-semibold">Partners&apos; keys</h2>
      <p className="max-w-prose text-muted-foreground">The AI keys that EPL partners connected themselves, the models they offer, and CTP&apos;s limits for them.</p>
    </div>
    <Brought page={page} />
  </section>
);

function Brought({ page }: { page: StaffBackendsPage }) {
  if (page.state === "off") return <EmptyState title="Not connected yet" body="The classroom router can't take keys from partners yet, or its token isn't in the settings. Partners see that on their own page too." />;
  if (page.state === "unavailable") return <EmptyState title="Not available right now" body="The classroom router didn't answer. Try again in a minute." />;
  const waits = ({ status }: StaffBackend) => (status === "needs_approval" ? 0 : 1);
  const partners = page.backends.filter(({ ownerKind }) => ownerKind === "partner").sort((a, b) => waits(a) - waits(b) || a.name.localeCompare(b.name));
  return (
    <div className="grid min-w-0 gap-6">
      {!page.ready && <p className="max-w-prose text-sm font-medium">The classroom router can't take new keys right now, because one of its settings is missing. The keys below still work.</p>}
      <BackendTrouble troubles={page.troubles} words={FOR_STAFF} hrefOf={(short) => `#backend-${short}`} />
      {page.lost > 0 && <StopLost keys={page.lost} />}
      {partners.length === 0 ? <EmptyState title="No partner connected a key yet" body="An EPL partner does that on their own page, under Your models." /> : (
        <ul aria-label="Partners' keys" className="grid gap-6 xl:grid-cols-2">{partners.map((backend) => <li key={backend.short} id={`backend-${backend.short}`} className="grid min-w-0 scroll-mt-20"><Backend backend={backend} /></li>)}</ul>
      )}
    </div>
  );
}
