// What each entry of the audit log says on staff's page. Pure: the ids are looked
// up in audit-log.ts, and this only gets the names.
//
// Only fields that are listed for an action are shown, each read as the type it
// should have. An action without words here still shows, with the names of its
// fields and none of their values, because nobody has checked what's in them.

import { backendName, USE_NAMES } from "../ai/backends";
import { ENVIRONMENT_LABELS, KEY_NAME_MAX } from "../ai/key-owner";
import { LIMIT_NAMES } from "../ai/limit-names";
import { SAMPLE_PEOPLE } from "../auth/sample-people";
import { badgeWord } from "../badges/badges";
import { daysInWords } from "../cohorts/cohorts";
import { FLAG_KEY, rolloutInWords } from "../experiments/flag-rollout";
import { splitInWords, versionsSchema } from "../experiments/flag-tests";
import { formatClassTime } from "../homework/weeks";
import { isPermission, PERMISSIONS, STAFF_ROLE_LABELS, STAFF_ROLES, TRACK_LABELS, TRACKS } from "../permissions";
import { isRole, ROLE_LABELS } from "../roles";
import { TEACHING_ROLES } from "../teaching";
import { isSeat } from "../team-badges/role-turns";
import { KIND_NAMES } from "../teams/shared";
import { DIMENSIONS } from "../homework/entry";
import { TERM_LABELS, TERM_SLUGS, TERMS } from "../semesters";
import { inTokens, providerModelSchema, shortSchema } from "../ai/brought";
import { modelsInWords } from "../ai/models";

export type AuditPerson = { /** For a link to everything about them. */ id: string; name: string };
export type AuditPart = string | AuditPerson;
export type AuditDetail = { label: string; value: string };
/** What came of something that was asked of the router. "unknown" is when there's no second entry. */
export type AuditOutcome = "happened" | "refused" | "unknown";
export type AuditEntry = { id: string; at: Date; parts: AuditPart[]; details: AuditDetail[]; outcome: AuditOutcome | null; /** Why, as they typed it. */ note: string | null };

/** The kinds in the filter, and how their actions start. */
export const AUDIT_KINDS = {
  people: { label: "Roles and accounts", starts: ["user."] },
  invitations: { label: "Invitations", starts: ["invitation."] },
  cohorts: { label: "Cohorts and tracks", starts: ["cohort."] },
  teams: { label: "Teams", starts: ["team."] },
  badges: { label: "Badges", starts: ["badge.", "evidence."] },
  homework: { label: "Homework", starts: ["homework."] },
  answers: { label: "Excuses and answers to share", starts: ["excuse.", "share_flag."] },
  attendance: { label: "Attendance", starts: ["attendance."] },
  project: { label: "Project pitches", starts: ["project."] },
  sections: { label: "Sections", starts: ["section."] },
  keys: { label: "Router keys", starts: ["router_key.", "code_key."] },
  limits: { label: "Router limits", starts: ["router_limits."] },
  voices: { label: "Voices", starts: ["router_voices."] },
  backends: { label: "Model backends", starts: ["router_backend.", "partner_backend."] },
  flags: { label: "Feature flags", starts: ["flag."] },
  other: { label: "Everything else", starts: [] },
} as const satisfies Record<string, { label: string; starts: readonly string[] }>;
export type AuditKind = keyof typeof AUDIT_KINDS;
export const isAuditKind = (value: string): value is AuditKind => Object.hasOwn(AUDIT_KINDS, value);

export type AuditRow = { id: string; actorId: string | null; action: string; targetType: string; targetId: string; metadata: unknown; note?: string | null; createdAt: Date };
/** The names behind the ids. An id that isn't in it is of something that's gone. */
export type AuditNames = {
  people: ReadonlyMap<string, string>;
  invitations: ReadonlyMap<string, string>;
  items: ReadonlyMap<string, string>;
  sections: ReadonlyMap<string, string>;
  cohorts: ReadonlyMap<string, string>;
  organizations: ReadonlyMap<string, string>;
  /** Whose key it is now, by the router's id for it. */
  keys: ReadonlyMap<string, string>;
  /** What came of an entry, by its id. */
  outcomes: ReadonlyMap<string, AuditOutcome>;
  /** When something was asked, by the id of that entry. */
  asked: ReadonlyMap<string, Date>;
};

const WHEN = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
/** "Dec 26, 2026, 3:04 PM", always New York time. */
export const auditTime = (date: Date) => WHEN.format(date).replace(/\u202f/g, " ");
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });

const GONE = "someone whose account is gone";
const list = (values: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(values);
/** "prompt_limit" and "promptLimit" are both "prompt limit". */
const spaced = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.]+/g, " ").toLowerCase();
/** The names in a record come from our code. Anything that doesn't look like one isn't shown. */
const isName = (name: string) => /^[a-z][a-z0-9_.]{0,63}$/i.test(name);

type Fields = Record<string, unknown>;
export const fieldsOf = (metadata: unknown): Fields => (typeof metadata === "object" && metadata !== null && !Array.isArray(metadata) ? (metadata as Fields) : {});
export const textIn = (fields: Fields, name: string): string | null => (typeof fields[name] === "string" && fields[name] !== "" ? (fields[name] as string).slice(0, 200) : null);
export const textsIn = (fields: Fields, name: string): string[] => (Array.isArray(fields[name]) ? (fields[name] as unknown[]).filter((each): each is string => typeof each === "string") : []);
const numberIn = (fields: Fields, name: string): number | null => (typeof fields[name] === "number" ? fields[name] : null);
export const isAsking = (action: string) => /[._]asked$/.test(action);
export const isRefusal = (action: string) => /[._]refused$/.test(action);

const detail = (label: string, value: string | null | undefined): AuditDetail[] => (value ? [{ label, value }] : []);

const roleWord = (role: string) => (isRole(role) ? ROLE_LABELS[role] : null);
const SECTION_ROLES: Record<string, string> = { FELLOW: "Fellow", TA: "TA", INSTRUCTOR: "Instructor" };
const EXCUSES: Record<string, string> = { ASKED: "Asked", APPROVED: "Excused", DECLINED: "Not excused" };
const KEY_KINDS: Record<string, string> = { CODE: "Coding", MODELS: "Models" };
const SOURCES: Record<string, string> = { csv: "A CSV file", invitation: "Their invitation", bootstrap: "The list of first staff in the settings", cohort: "The end of a cohort" };
const METHODS: Record<string, string> = { github: "GitHub", "magic-link": "A link in an email" };
const wordFrom = (words: Record<string, string>, value: string | null) => (value !== null && Object.hasOwn(words, value) ? words[value]! : null);

type About = { row: AuditRow; fields: Fields; names: AuditNames; /** Who or what it was done to. */ target: AuditPart };
type Words = {
  say: (about: About) => AuditPart[];
  details?: (about: About) => AuditDetail[];
  /** Who did it when the record names nobody. Without this, it was a person whose account is gone. */
  nobody?: string;
};

/** Old roles were one word, and later ones are a list. */
const roles = (fields: Fields, name: string) => {
  const words = [...textsIn(fields, name), ...(textIn(fields, name) ? [textIn(fields, name)!] : [])].flatMap((role) => roleWord(role) ?? []);
  return words.length > 0 ? list(words) : null;
};
const nameOf = (names: ReadonlyMap<string, string>, id: string | null, gone: string) => (id === null ? null : (names.get(id) ?? gone));
const places = ({ fields, names }: About) => [
  ...detail("Cohort", nameOf(names.cohorts, textIn(fields, "cohortId"), "One that's gone")),
  ...detail("Organization", nameOf(names.organizations, textIn(fields, "organizationId"), "One that's gone")),
];
const several = (label: string, names: ReadonlyMap<string, string>, ids: string[]) => detail(label, ids.length > 0 ? list(ids.map((id) => names.get(id) ?? "one that's gone")) : null);
const invitation = (about: About) => [...detail("Role", roles(about.fields, "role")), ...places(about)];
const version = ({ fields }: About) => detail("Version", numberIn(fields, "version")?.toString());
/** The commit of the homework repo, when an instructor resynced. */
const imported = (about: About) => [...version(about), ...detail("From commit", /^[0-9a-f]{7}$/.exec(textIn(about.fields, "commit") ?? "")?.[0])];
const homework = ({ fields, names }: About) => detail("Homework", nameOf(names.items, textIn(fields, "itemId"), "One that's gone"));
const goesOut = (about: About) => {
  const when = textIn(about.fields, "when");
  const time = when !== null && when !== "hold" && when !== "usual" && !Number.isNaN(Date.parse(when)) ? formatClassTime(new Date(when)) : null;
  return [...detail("Week", numberIn(about.fields, "week")?.toString()), ...homework(about), ...detail("Goes out", when === "hold" ? "Held back" : when === "usual" ? "At the usual time" : time)];
};
const section = ({ fields, names }: About) => detail("Section", nameOf(names.sections, textIn(fields, "sectionId"), "One that's gone"));
const weekOf = ({ fields }: About) => detail("Week", numberIn(fields, "week")?.toString());
const missed = (about: About) => [...section(about), ...weekOf(about), ...detail("They asked for it", about.fields.asked === true ? "Yes" : null)];
const prep = ({ fields }: About) => detail("Interview prep", fields.interviewPrep === true ? "Yes" : fields.interviewPrep === false ? "No" : null);
const sectionRole = (fields: Fields, name: string) => wordFrom(SECTION_ROLES, textIn(fields, name));

/** The router's id or name for a key. The key itself starts with sk-, and would never be shown if it ended up here. */
const notAKey = (value: string | null) => (value !== null && /^[\w-]{1,40}$/.test(value) && !value.startsWith("sk-") ? value : null);
/** What its owner calls it. Not shown when it's longer than a name can be, or looks like a key. */
const calledIt = (value: string | null) => (value !== null && /^(?!sk-)[^\p{Cc}]+$/u.test(value) && value.length <= KEY_NAME_MAX ? value : null);
const keyId = (fields: Fields) => notAKey(textIn(fields, "routerId") ?? textIn(fields, "keyId"));
/** The last day a key works, as it was picked: a day, or null for none. Older entries don't say. */
const lastDay = (fields: Fields) => {
  const day = textIn(fields, "lastDay");
  if (day === null) return fields.lastDay === null ? "None" : null;
  return /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) ? DAY.format(new Date(day)) : null;
};
const environment = (fields: Fields, name = "environment") => wordFrom(ENVIRONMENT_LABELS, textIn(fields, name));
/** Names the platform doesn't know are left out. */
const modelList = (label: string) => (fields: Fields, name: string) => detail(label, modelsInWords(textsIn(fields, name)));
const keyModels: Words["details"] = (about) => [...holder(about), ...detail("Works for", modelsInWords(textsIn(about.fields, "models")) || "Nothing")];
const newKey = ({ fields }: About) => [...detail("Called", calledIt(textIn(fields, "label"))), ...detail("For", environment(fields)), ...(textsIn(fields, "models").length > 0 ? modelList("Works for")(fields, "models") : detail("Kind", wordFrom(KEY_KINDS, textIn(fields, "kind")))), ...detail("Key's name", notAKey(textIn(fields, "name"))), ...detail("Key's id", keyId(fields)), ...detail("Last day", lastDay(fields)), ...detail("Limits", wordFrom({ shared: "Shared with the other keys", own: "Its own" }, textIn(fields, "limits")))];
/** Made by the person who owns it. */
const isOwn = ({ row }: About) => row.targetType === "user" && row.actorId !== null && row.actorId === row.targetId;
const linked = ({ fields }: About) => [...detail("For", environment(fields)), ...detail("Key's id", keyId(fields))];
const holder = ({ row, names }: About) => detail("Whose key it is now", names.keys.get(row.targetId) ?? "Not linked to anyone");
const STATES: Record<string, string> = { active: "resume", paused: "pause", off: "turn off" };
const stateOf = ({ fields, target }: About): AuditPart[] => [`${wordFrom(STATES, textIn(fields, "state")) ?? "change"} `, target, ...(textIn(fields, "state") === "off" ? [" for good"] : [])];

const amounts = (fields: Fields, name: string) =>
  Object.entries(fieldsOf(fields[name]))
    .filter(([key, value]) => isName(key) && (value === null || typeof value === "number"))
    .map(([key, value]) => `${spaced(key)} ${value === null ? "back to the default" : (value as number).toLocaleString("en-US")}`);
/** Names of voices are plain words. Anything else that got in here isn't shown. */
const voiceNames = (values: string[]) => values.filter((value) => /^[\w-]{1,32}$/.test(value)).join(", ");
const voices = ({ fields }: About) => [...detail("Added", voiceNames(textsIn(fields, "added"))), ...detail("Removed", voiceNames(textsIn(fields, "removed"))), ...detail("Default", voiceNames([textIn(fields, "default") ?? ""])), ...detail("List", fields.own === true ? "The router's own" : null)];
const limits = ({ fields }: About) => [...detail("Limits", amounts(fields, "limits").join(", ")), ...detail("Tokens in a request", amounts(fields, "tokens").join(", "))];
const promptLimit = (about: About) => [...detail("Prompt limit", about.fields.tokens === null ? "Back to the one for every key" : numberIn(about.fields, "tokens") !== null ? `${numberIn(about.fields, "tokens")!.toLocaleString("en-US")} tokens` : null), ...holder(about)];

const badge = ({ fields }: About) => badgeWord(textIn(fields, "badge"));
const isLevel = ({ fields }: About) => textIn(fields, "badge") === "LEVEL";
/** Levels are written down as people see them, like FE2. */
const levels = (about: About) => (isLevel(about) ? beforeAfter(level(about.fields, "from"), level(about.fields, "to")) : []);
const level = (fields: Fields, name: string) => (/^FE\d$/.test(textIn(fields, name) ?? "") ? textIn(fields, name) : null);
/** Staff roles and single permissions, by the names the People page has for them. */
const access = (fields: Fields, name: string) => {
  const words = textsIn(fields, name).flatMap((item) => STAFF_ROLES.filter((role) => role === item).map((role) => STAFF_ROLE_LABELS[role]).concat(isPermission(item) ? PERMISSIONS[item] : []));
  return words.length > 0 ? words.join(", ") : "None";
};
/** The tracks someone is an instructor or a TA of, kept like "TA.WEB_DEV". */
const teachingWords = (items: readonly string[]) => items.flatMap((item) => TEACHING_ROLES.flatMap((role) => TRACKS.filter((name) => item === `${role}.${name}`).map((name) => `${ROLE_LABELS[role]}, ${TRACK_LABELS[name].toLowerCase()}`)));
const teaches = (fields: Fields, name: string) => teachingWords(textsIn(fields, name)).join(". ") || "Nothing";
/** What an invitation gives besides its role. */
const gives = (fields: Fields, name: string) => {
  const both = [access(fields, name), teachingWords(textsIn(fields, name)).join(". ")].filter((words) => words !== "" && words !== "None");
  return both.join(". ") || null;
};
const beforeAfter = (before: string | null, after: string | null) => [...detail("Before", before), ...detail("After", after)];

/** The router's id for an account. Its name is in the router, so the page has only this. */
const account = (value: string | null) => (value !== null && /^(anthropic:[a-z0-9]{1,20}|workers-ai|elevenlabs)$/.test(value) ? value : null);
const accountName = (value: string | null) => (account(value) ? backendName({ id: account(value)! }) : null);
const dollarsOrNone = (fields: Fields, name: string) => (fields[name] === null ? "None" : (numberIn(fields, name)?.toLocaleString("en-US") ?? null));
/** What was changed about an account, only the fields that were. */
const accountSettings = ({ fields }: About) => {
  const set = fieldsOf(fields.set);
  return [
    ...detail("Name", set.name === null ? "Taken away" : textIn(set, "name")?.startsWith("sk-") ? null : textIn(set, "name")),
    ...detail("Limit a month", dollarsOrNone(set, "limit")),
    ...detail("Warns from", numberIn(set, "warn") === null ? null : `${numberIn(set, "warn")}%`),
    ...detail("Owner", set.partner === true ? "An EPL partner" : set.partner === false ? "CTP" : null),
    ...detail("Goes on with", set.failover === null ? "Nothing" : accountName(textIn(set, "failover"))),
    ...detail("At most for that", dollarsOrNone(set, "failoverMax")),
  ];
};
const accountUses = ({ fields }: About) => {
  const [uses, platform] = [fieldsOf(fields.uses), fieldsOf(fields.platform)];
  return [
    ...Object.entries(USE_NAMES).flatMap(([use, label]) => detail(label, accountName(textIn(uses, use)))),
    ...detail("The platform's own key", notAKey(textIn(platform, "routerId"))),
    ...detail("Its backend", platform.routerId ? (platform.backend === null ? "The usual one" : accountName(textIn(platform, "backend"))) : null),
  ];
};
const keyAccount = (about: About) => [...detail("Account", about.fields.backend === null ? "The usual ones" : accountName(textIn(about.fields, "backend"))), ...holder(about)];
const keyLimits = (about: About) => [
  ...detail("Limits", Object.entries(fieldsOf(about.fields.limits)).filter(([name, value]) => Object.hasOwn(LIMIT_NAMES, name) && (value === null || typeof value === "number")).map(([name, value]) => `${LIMIT_NAMES[name as keyof typeof LIMIT_NAMES]} ${value === null ? "like every key" : (value as number).toLocaleString("en-US")}`).join(", ")),
  ...holder(about),
];
const ofAccount = ({ fields }: About) => detail("Account", accountName(textIn(fields, "backend")));
const OWNERS: Record<string, string> = { CTP: "CTP", NONE: "Nobody" };
/** Who owned a backend, or does now, as the entry has it. */
const ownerAs = ({ fields, names }: About, kind: string, users: string) => {
  const people = textsIn(fields, users).map((id) => names.people.get(id) ?? GONE);
  return people.length > 0 ? list(people) : wordFrom(OWNERS, textIn(fields, kind));
};
/** What going on with CTP's does with the owner: it ends once the router changed that, and stays when it refused. */
const newOwner = (ended: string) => (about: About) => [...beforeAfter(ownerAs(about, "from", "fromUsers"), ownerAs(about, "to", "toUsers")), ...detail("Keys that went back to the usual backends", (numberIn(about.fields, "keys") ?? 0) > 0 ? String(numberIn(about.fields, "keys")) : null), ...detail("Going on with CTP's when it's full", about.fields.failoverEnded === true ? ended : null)];
/** The provider's names of models. One that looks like something else isn't shown. */
const providerModels = (names: string[]) => { const known = names.filter((name) => providerModelSchema.safeParse(name).success); return known.length > 0 ? list(known) : null; };
const tokensIn = (fields: Fields, name: string) => (fields[name] === null ? "None" : numberIn(fields, name) === null ? null : inTokens(numberIn(fields, name)!));
const partnerSettings = ({ fields }: About) => [
  ...detail("Models", Array.isArray(fields.models) && fields.models.length === 0 ? "None" : providerModels(textsIn(fields, "models"))),
  ...detail("Taken away", providerModels(textIn(fields, "removed") ? [textIn(fields, "removed")!] : [])),
  ...detail("The partner's limit for everyone a month", tokensIn(fields, "ownerLimit")),
  ...detail("The partner's limit for each key a month", tokensIn(fields, "ownerKeyLimit")),
  ...detail("CTP's limit for everyone a month", tokensIn(fields, "limit")),
  ...detail("CTP's limit for each key a month", tokensIn(fields, "keyLimit")),
];
const partnerHost = ({ fields }: About) => detail("Address", /^[a-z0-9.-]{4,200}$/.exec(textIn(fields, "host") ?? "")?.[0]);
const onOrOff = ({ fields }: About) => (fields.on === true ? "on" : "off");
const ownerLimit = ({ fields }: About) => detail("Limit a month", dollarsOrNone(fields, "limit"));

const track = (fields: Fields, name: string) => (fields[name] === null ? "None" : wordFrom(TRACK_LABELS, textIn(fields, name)));
const dayIn = (fields: Fields, name: string) => (/^\d{4}-\d\d-\d\d$/.test(textIn(fields, name) ?? "") ? textIn(fields, name) : null);
/** The name and days of a cohort, as they were saved. */
const cohortAs = (fields: Fields, name: string) => {
  const saved = fieldsOf(fields[name]);
  const days = (of: Fields) => daysInWords(dayIn(of, "startsOn"), dayIn(of, "endsOn"));
  // Before cohorts had semesters, the days were the cohort's own.
  const when = "fall" in saved || "spring" in saved ? TERMS.map((term) => `${TERM_LABELS[term]}: ${days(fieldsOf(saved[TERM_SLUGS[term]]))}`).join(". ") : days(saved);
  return textIn(saved, "name") && `${textIn(saved, "name")}, ${when}`;
};

const evidence = ({ fields }: About) => [...detail("Part", DIMENSIONS.find(({ id }) => id === textIn(fields, "part"))?.name), ...detail("Week", numberIn(fields, "week")?.toString()), ...detail("Level", textIn(fields, "level"))];
const LIMITS = "the classroom router's limits";
const SCRIPT = "The sections script";
/** A flag's rollout from an entry, in words. */
const flagState = (value: unknown): string | null => {
  const fields = fieldsOf(value);
  return typeof fields.enabled === "boolean" ? rolloutInWords({ enabled: fields.enabled, percent: numberIn(fields, "percent") ?? 0, roles: textsIn(fields, "roles").filter(isRole) }) : null;
};
const LIST_CHANGES = { added: "Added a choice", edited: "Changed a choice", hidden: "Hid a choice", shown: "Showed a choice again", deleted: "Deleted a choice", copied: "Copied another section's list", sizes: "Set team sizes", pitch_hidden: "Took a pitch off the list", pitch_shown: "Put a pitch back on the list" };
const classTime = (when: string | null) => (when && !Number.isNaN(Date.parse(when)) ? formatClassTime(new Date(when)) : null);
const did = (words: string): Words["say"] => ({ target }) => [` ${words} `, target];

const meetingRules = (value: unknown): string | null => {
  const [late, camera] = [numberIn(fieldsOf(value), "lateAfter"), numberIn(fieldsOf(value), "cameraShare")];
  return late === null || camera === null ? null : `Late after ${late} minutes, camera on for at least ${camera}%`;
};

const semester = ({ fields }: About) => detail("Semester", wordFrom(TERM_LABELS, textIn(fields, "term")));
const teamIn = (fields: Fields) => textIn(fields, "team") ?? "without a name";
const teamAs = (fields: Fields, name: string) => ["name", "section", "noProject", "madeFor", "project", "projectUrl", "repoUrl", "repoLabels", "plans", "brainstorm"].flatMap((each) => { const says = textIn(fieldsOf(fields[name]), each); return says ? [each === "brainstorm" ? "has the Planning board" : says] : []; }).join(", ") || null;
const teamDetails = (about: About) => [...detail("As", teamAs(about.fields, "to")), ...detail("Track", track(about.fields, "track")), ...semester(about), ...places(about)];
const sharedAs = (fields: Fields, name: string) => {
  const about = fieldsOf(fields[name]);
  const teams = textsIn(about, "teams");
  const kind = wordFrom(KIND_NAMES, textIn(about, "kind"));
  return `${textIn(about, "name") ?? "Without a name"}${kind ? `, ${kind}` : ""} (${teams.length > 0 ? list(teams) : "no teams"}): ${textIn(about, "about") ?? ""}`;
};
const sharedIn = (fields: Fields) => textIn(fields, "shared") ?? "without a name";
const sitsOut = (fields: Fields) => isSeat(textIn(fields, "role") ?? "");
const teamRole = ({ fields }: About) => [...detail("Role", sitsOut(fields) ? "Sits out" : badgeWord(textIn(fields, "role"))), ...detail("Sprint", numberIn(fields, "sprint")?.toString())];
const WORDS: Record<string, Words> = {
  "user.role_changed": {
    // They signed in and got the role an invitation or the settings had for them.
    say: ({ row, target }) => (row.actorId === row.targetId && row.actorId ? [" got their role by signing in"] : [" set the role of ", target]),
    details: ({ fields }) => [...beforeAfter(roles(fields, "from"), roles(fields, "to")), ...detail("From", wordFrom(SOURCES, textIn(fields, "source"))), ...detail("Signed in with", wordFrom(METHODS, textIn(fields, "method")))],
    nobody: "The platform",
  },
  "user.roles_changed": { say: did("changed the roles of"), details: ({ fields }) => [...beforeAfter(roles(fields, "from"), roles(fields, "to")), ...detail("From", wordFrom(SOURCES, textIn(fields, "source")))] },
  "user.staff_access_changed": { say: did("changed the staff roles of"), details: ({ fields }) => beforeAfter(access(fields, "from"), access(fields, "to")), nobody: "The script that restores an Admin" },
  "user.teaching_changed": { say: ({ row, target }) => (row.actorId === row.targetId && row.actorId ? [" got what they teach by signing in"] : [" changed what ", target, " teaches"]), details: ({ fields }) => beforeAfter(teaches(fields, "from"), teaches(fields, "to")) },
  "user.placed": { say: ({ target }) => [" gave ", target, " a place"], details: (about) => [...places(about), ...detail("As", roles(about.fields, "role"))] },
  "user.authenticator_connected": { say: () => [" connected an authenticator app"] },
  "user.authenticator_reset": { say: did("reset the authenticator app of") },
  "user.closed": {
    say: did("removed the account of"),
    details: ({ fields, names }) => [
      ...detail("Router keys turned off", numberIn(fields, "keys")?.toString()),
      ...several("Cohorts they were in", names.cohorts, textsIn(fields, "cohorts")),
      ...several("Sections they were in", names.sections, textsIn(fields, "sections")),
      ...several("Organizations they were in", names.organizations, textsIn(fields, "organizations")),
    ],
  },
  "user.sample_picked": { say: ({ fields }) => { const sample = SAMPLE_PEOPLE.find(({ email }) => email === textIn(fields, "sample")); return [` became ${sample ? `${sample.name}, ` : ""}a made-up person on staging`]; } },
  "invitation.changed": { say: did("changed what the invitation gives of"), details: (about) => [...detail("Role", roles(about.fields, "role")), ...beforeAfter(gives(about.fields, "from") ?? "Only the role", gives(about.fields, "to") ?? "Only the role")] },
  "invitation.created": { say: did("invited"), details: (about) => [...invitation(about), ...detail("Also gives", gives(about.fields, "gives")), ...detail("Open until", timeIn(about.fields, "expiresAt")), ...detail("From", wordFrom(SOURCES, textIn(about.fields, "source")))] },
  "invitation.emailed": { say: did("emailed the invitation to"), details: invitation },
  "invitation.revoked": { say: did("revoked the invitation of"), details: invitation },
  "invitation.accepted": { say: did("accepted the invitation for"), details: (about) => [...invitation(about), ...detail("Signed in with", wordFrom(METHODS, textIn(about.fields, "method")))] },
  "cohort.created": { say: did("added the cohort"), details: ({ fields }) => detail("As", cohortAs(fields, "to")) },
  "cohort.changed": { say: did("changed the cohort"), details: ({ fields }) => beforeAfter(cohortAs(fields, "from"), cohortAs(fields, "to")) },
  "cohort.finished": { say: ({ target }) => [" made the fellows of ", target, " alumni"], details: ({ fields }) => [...detail("How many", numberIn(fields, "people")?.toString()), ...detail("Router keys paused", numberIn(fields, "keys")?.toString())] },
  "cohort.keys_paused": { say: ({ target }) => [" paused router keys of alumni of ", target], details: ({ fields }) => detail("Router keys paused", numberIn(fields, "keys")?.toString()) },
  "cohort.member_added": { say: ({ target }) => [" put ", target, " in a cohort"], details: (about) => [...places(about), ...detail("As", roles(about.fields, "role"))] },
  "cohort.member_removed": { say: ({ target }) => [" took ", target, " out of a cohort"], details: (about) => [...places(about), ...detail("Track", track(about.fields, "track")), ...detail("Track in fall", track(about.fields, "fall")), ...detail("Track in spring", track(about.fields, "spring")), ...detail("Was", roles(about.fields, "role"))] },
  "cohort.dropped": { say: ({ target }) => [" dropped ", target, " from a cohort"], details: (about) => [...places(about), ...detail("Router keys paused", numberIn(about.fields, "keys")?.toString())] },
  "cohort.drop_undone": { say: ({ target }) => [" took back that ", target, " was dropped"], details: places },
  "cohort.track_changed": { say: did("changed the track of"), details: (about) => [...beforeAfter(track(about.fields, "from"), track(about.fields, "to")), ...semester(about), ...places(about)] },
  "cohort.partner_added": { say: ({ target }) => [" said that ", target, " works with a cohort"], details: places },
  "cohort.partner_removed": { say: ({ target }) => [" said that ", target, " doesn't work with a cohort anymore"], details: places },
  "badge.given": { say: (about) => (isLevel(about) ? [" moved ", about.target, " up a level"] : [" gave ", about.target, badge(about) ? ` the ${badge(about)} badge` : " a badge"]), details: (about) => [...levels(about), ...detail("Team", textIn(about.fields, "team")), ...detail("Sprint", numberIn(about.fields, "sprint")?.toString()), ...detail("What the role asks for", about.fields.met === false ? "Not all of it was met" : null)], nobody: "The platform or someone whose account is gone" },
  "badge.not_given": { say: (about) => [` decided that a sprint doesn't give `, about.target, badge(about) ? ` the ${badge(about)} badge` : " a badge"], details: (about) => [...detail("Team", textIn(about.fields, "team")), ...detail("Sprint", numberIn(about.fields, "sprint")?.toString())] },
  "badge.taken_away": { say: (about) => (isLevel(about) ? [" moved ", about.target, " down a level"] : [` took ${badge(about) ? `the ${badge(about)} badge` : "a badge"} from `, about.target]), details: levels },
  "evidence.accepted": { say: ({ target }) => [" accepted evidence of ", target], details: evidence },
  "evidence.not_yet": { say: ({ target }) => [" said that evidence of ", target, " doesn't count yet"], details: evidence },
  "evidence.taken_back": { say: ({ target }) => [" took back that evidence of ", target, " was accepted"], details: evidence },
  "evidence.summary_sent": { say: ({ target }) => [" sent ", target, " a note about a sprint"], details: teamRole },
  "evidence.summary_changed": { say: ({ target }) => [" changed the note about a sprint for ", target], details: teamRole },
  "evidence.summary_taken_back": { say: ({ target }) => [" took back the note about a sprint for ", target], details: teamRole },
  "evidence.note_changed": { say: ({ target }) => [" changed the feedback for ", target], details: evidence },
  "flag.added": { say: did("added the feature flag") },
  "flag.rolled_out": { say: did("changed who gets the feature flag"), details: ({ fields }) => beforeAfter(flagState(fields.from), flagState(fields.to)) },
  "flag.turned_off": { say: did("turned off the feature flag"), details: ({ fields }) => detail("Before", flagState(fields.from)) },
  "flag.test_started": { say: did("started an A/B test of the feature flag"), details: ({ fields }) => [...detail("Versions", versionsSchema.safeParse(fields.versions).data ? splitInWords(versionsSchema.parse(fields.versions)) : null), ...detail("Judged by", textIn(fields, "metric"))] },
  "flag.test_stopped": { say: did("stopped the A/B test of the feature flag"), details: ({ fields }) => detail("Everyone gets", textIn(fields, "picked")) },
  "homework.solution_imported": { say: did("changed the solution or the right answers for"), details: imported, nobody: "The homework import" },
  "homework.imported": { say: did("saved a draft of"), details: imported, nobody: "The homework import" },
  "homework.published": { say: did("published"), details: (about) => [...version(about), ...several("Only in", about.names.sections, textsIn(about.fields, "sections"))], nobody: "The platform or someone whose account is gone" },
  "homework.quiz_closed": { say: did("closed the quiz"), details: (about) => [...several("In", about.names.sections, textsIn(about.fields, "sections")), ...detail("Turned in by closing it", numberIn(about.fields, "turnedInByClosing")?.toString())] },
  "homework.date_set": { say: ({ target }) => [" set when homework goes out in ", target], details: goesOut },
  "excuse.approved": { say: ({ target }) => [" excused ", target, " from homework"], details: (about) => [...homework(about), ...detail("Before", wordFrom(EXCUSES, textIn(about.fields, "from")))] },
  "excuse.declined": { say: ({ target }) => [" didn't excuse ", target, " from homework"], details: (about) => [...homework(about), ...detail("Before", wordFrom(EXCUSES, textIn(about.fields, "from")))] },
  "excuse.old_work": { say: ({ target }) => [" excused ", target, " from what was due before they joined"], details: (about) => [...section(about), ...detail("They joined in", numberIn(about.fields, "week") === null ? null : `Week ${numberIn(about.fields, "week")}`), ...detail("Pieces", numberIn(about.fields, "count")?.toString()), ...detail("Got a no before", numberIn(about.fields, "refused")?.toString())] },
  "excuse.old_work_taken_back": { say: ({ target }) => [" took back that ", target, " was excused from what was due before they joined"], details: (about) => [...section(about), ...detail("Pieces", numberIn(about.fields, "count")?.toString())] },
  "attendance.confirmed": { say: did("confirmed the attendance of"), details: (about) => [...weekOf(about), ...detail("Class", about.fields.inPerson === true ? "In person" : about.fields.inPerson === false ? "Remote" : null)] },
  "attendance.opened_again": { say: did("opened the attendance again of"), details: weekOf },
  "attendance.rules_changed": { say: did("changed what a meeting marks in"), details: ({ fields }) => beforeAfter(meetingRules(fields.from), meetingRules(fields.to)) },
  "attendance.excused": { say: ({ target, fields }) => [" excused ", target, fields.about === "camera" ? " from having the camera on" : " from a class"], details: missed },
  "attendance.unexcused": { say: ({ target, fields }) => [" didn't excuse ", target, fields.about === "camera" ? " from having the camera on" : " from a class"], details: missed },
  "project.list_changed": { say: did("changed the voting list of"), details: ({ fields }) => [...detail("What", wordFrom(LIST_CHANGES, textIn(fields, "what"))), ...detail("Copied", numberIn(fields, "count")?.toString())] },
  "project.dates_set": { say: ({ target }) => [" set until when to pitch and rank in ", target], details: ({ fields }) => [...detail("Pitches close", classTime(textIn(fields, "pitches"))), ...detail("Rankings close", classTime(textIn(fields, "votes")))] },
  "share_flag.added": { say: ({ target }) => [" flagged an answer of ", target, " to share in class"], details: homework },
  "share_flag.note_changed": { say: ({ target }) => [" changed the note for ", target, " on an answer to share"], details: homework },
  "share_flag.removed": { say: ({ target }) => [" took the flag off an answer of ", target], details: homework },
  "section.added": { say: did("added the section"), nobody: SCRIPT },
  "section.changed": { say: did("changed the section"), details: ({ fields }) => [...detail("Old name", textIn(fields, "from")), ...detail("New name", textIn(fields, "to")), ...detail("New class dates for", weeks(fields))], nobody: SCRIPT },
  "section.member_added": { say: ({ target }) => [" put ", target, " in a section"], details: (about) => [...section(about), ...detail("As", sectionRole(about.fields, "role")), ...(about.fields.interviewPrep === true ? prep(about) : [])], nobody: SCRIPT },
  "section.member_changed": {
    say: ({ target }) => [" changed the place of ", target, " in a section"],
    details: (about) => [...section(about), ...(textIn(about.fields, "from") === textIn(about.fields, "to") ? [] : beforeAfter(sectionRole(about.fields, "from"), sectionRole(about.fields, "to"))), ...prep(about)],
    nobody: SCRIPT,
  },
  "section.member_removed": { say: ({ target }) => [" took ", target, " out of a section"], details: (about) => [...section(about), ...detail("Was", sectionRole(about.fields, "role"))], nobody: SCRIPT },
  "router_key.create_asked": { say: (about) => (isOwn(about) ? [" asked the router to make a key of their own"] : did("asked the router to make a key for")(about)), details: newKey },
  "router_key.created": { say: (about) => (isOwn(about) ? [" made a key of their own"] : did("created a key for")(about)), details: newKey },
  "router_key.create_refused": { say: ({ target }) => [" couldn't create a key for ", target, ", because the router refused"], details: newKey },
  "team.created": { say: ({ fields }) => [" added the team ", teamIn(fields)], details: teamDetails },
  "team.changed": { say: ({ fields }) => [" changed the team ", teamIn(fields)], details: ({ fields }) => beforeAfter(teamAs(fields, "from"), teamAs(fields, "to")) },
  "team.member_added": { say: ({ target, fields }) => [" put ", target, " on the team ", teamIn(fields)], details: (about) => [...semester(about), ...places(about)] },
  "team.member_left": { say: ({ target, fields }) => [" took ", target, " off the team ", teamIn(fields)], details: (about) => [...semester(about), ...places(about)] },
  "team.role_picked": { say: ({ target, fields }) => [" picked ", target, sitsOut(fields) ? " to sit out a sprint on the team " : " for a role on the team ", teamIn(fields)], details: teamRole },
  "team.role_cleared": { say: ({ target, fields }) => (sitsOut(fields) ? [" took back that ", target, " sits out a sprint on the team ", teamIn(fields)] : [" took a role on the team ", teamIn(fields), " from ", target]), details: teamRole },
  "team.sprint_closed": { say: ({ fields }) => [` closed Sprint ${numberIn(fields, "sprint") ?? ""} of the team `, teamIn(fields)], details: (about) => [...semester(about), ...places(about)] },
  "team.board_published": { say: ({ fields }) => [` published the board of Sprint ${numberIn(fields, "sprint") ?? ""} of the team `, teamIn(fields)], details: (about) => [...detail("Repo", textIn(about.fields, "repo")), ...(["made", "changed", "linked"] as const).flatMap((name) => detail({ made: "New issues", changed: "Changed issues", linked: "Links" }[name], numberIn(about.fields, name)?.toString())), ...places(about)] },
  "team.work_published": { say: ({ fields }) => [` put the work of Sprint ${numberIn(fields, "sprint") ?? ""} on GitHub for the team `, teamIn(fields)], details: (about) => [...detail("Repo", textIn(about.fields, "repo")), ...detail("Changed issues", numberIn(about.fields, "changed")?.toString()), ...places(about)] },
  "team.issue_added": { say: ({ fields }) => [" added an issue on GitHub for the team ", teamIn(fields)], details: (about) => [...detail("Repo", textIn(about.fields, "repo")), ...detail("Links", numberIn(about.fields, "linked")?.toString()), ...places(about)] },
  "team.issue_taken": { say: ({ fields }) => [" took an issue on GitHub for the team ", teamIn(fields)], details: (about) => [...detail("From", textIn(about.fields, "from")), ...detail("Repo", textIn(about.fields, "repo")), ...detail("Issue", numberIn(about.fields, "number")?.toString()), ...places(about)] },
  "team.sprint_reopened": { say: ({ fields }) => [` opened Sprint ${numberIn(fields, "sprint") ?? ""} of the team `, teamIn(fields), " again"], details: (about) => [...semester(about), ...places(about)] },
  "team.shared_created": { say: ({ fields }) => [" connected teams as ", sharedIn(fields)], details: (about) => [...detail("As", sharedAs(about.fields, "to")), ...semester(about), ...places(about)] },
  "team.shared_changed": { say: ({ fields }) => [" changed what connects the teams of ", sharedIn(fields)], details: (about) => [...beforeAfter(sharedAs(about.fields, "from"), sharedAs(about.fields, "to")), ...semester(about), ...places(about)] },
  "team.note_changed": { say: ({ fields }) => [" changed their note about the team ", teamIn(fields)], details: (about) => [...weekOf(about), ...detail("Track", track(about.fields, "track")), ...places(about)] },
  "team.note_deleted": { say: ({ fields }) => [" deleted their note about the team ", teamIn(fields)], details: (about) => [...weekOf(about), ...detail("Track", track(about.fields, "track")), ...places(about)] },
  "team.partner_added": { say: ({ target, fields }) => [" linked ", target, " to the team ", teamIn(fields)], details: (about) => [...semester(about), ...places(about)] },
  "team.partner_removed": { say: ({ target, fields }) => [" ended the link of ", target, " to the team ", teamIn(fields)], details: (about) => [...semester(about), ...places(about)] },
  "router_key.environment_set": { say: ({ target }) => [" changed what a key of ", target, " is for"], details: ({ fields }) => [...beforeAfter(environment(fields, "from"), environment(fields, "to")), ...detail("Key's id", keyId(fields))] },
  // From when a team's key was in one person's name too.
  "router_key.team_set": { say: ({ fields }) => (textIn(fields, "to") ? [" gave a key to the team ", textIn(fields, "to")!] : [" took a key off the team ", textIn(fields, "from") ?? "that had it"]), details: (about) => [...linked(about), ...(textIn(about.fields, "to") ? detail("Team before", textIn(about.fields, "from")) : [])] },
  "router_key.given": { say: did("linked a key to"), details: linked },
  "router_key.taken_off": { say: did("unlinked a key from"), details: linked },
  "router_key.change_asked": { say: (about) => [" asked the router to ", ...stateOf(about)], details: holder },
  "router_key.change_refused": { say: (about) => [" couldn't ", ...stateOf(about), ", because the router refused"], details: holder },
  "router_key.paused": { say: did("paused"), details: holder },
  "router_key.resumed": { say: did("resumed"), details: holder },
  "router_key.turned_off": { say: ({ target }) => [" turned off ", target, " for good"], details: holder },
  "router_key.prompt_limit_change_asked": { say: did("asked the router to change the prompt limit of"), details: promptLimit },
  "router_key.prompt_limit_changed": { say: did("changed the prompt limit of"), details: promptLimit },
  "router_key.prompt_limit_change_refused": { say: ({ target }) => [" couldn't change the prompt limit of ", target, ", because the router refused"], details: promptLimit },
  "router_key.grant_changed": { say: ({ target }) => [" changed which models ", target, " may use"], details: ({ fields }) => [...modelList("Given")(fields, "give"), ...modelList("Taken away")(fields, "take")] },
  "router_key.models_change_asked": { say: did("asked the router to take models off"), details: keyModels },
  "router_key.models_changed": { say: did("took models off"), details: keyModels },
  "router_key.models_change_refused": { say: ({ target }) => [" couldn't take models off ", target, ", because the router refused"], details: keyModels },
  "router_key.limits_change_asked": { say: did("asked the router to change the limits of"), details: keyLimits },
  "router_key.limits_changed": { say: did("changed the limits of"), details: keyLimits },
  "router_key.limits_change_refused": { say: ({ target }) => [" couldn't change the limits of ", target, ", because the router refused"], details: keyLimits },
  "partner_backend.key_asked": { say: did("asked the router to take an AI key for") },
  "partner_backend.key_opened": { say: did("could put in an AI key for") },
  "partner_backend.key_refused": { say: ({ target }) => [" couldn't put in an AI key for ", target, ", because the router refused"] },
  "partner_backend.change_asked": { say: did("asked the router to change"), details: partnerSettings },
  "partner_backend.changed": { say: did("changed"), details: partnerSettings },
  "partner_backend.change_refused": { say: ({ target }) => [" couldn't change ", target, ", because the router refused"], details: partnerSettings },
  "partner_backend.approve_asked": { say: did("asked the router to approve the address of"), details: partnerHost },
  "partner_backend.approved": { say: did("approved the address of"), details: partnerHost },
  "partner_backend.approve_refused": { say: ({ target }) => [" couldn't approve the address of ", target, ", because the router refused"], details: partnerHost },
  "partner_backend.state_asked": { say: (about) => [` asked the router to turn ${onOrOff(about)} `, about.target] },
  "partner_backend.state_changed": { say: (about) => [` turned ${onOrOff(about)} `, about.target] },
  "partner_backend.state_refused": { say: (about) => [` couldn't turn ${onOrOff(about)} `, about.target, ", because the router refused"] },
  "partner_backend.delete_asked": { say: did("asked the router to delete") },
  "partner_backend.deleted": { say: ({ target }) => [" deleted ", target, " and its AI key"] },
  "partner_backend.delete_refused": { say: ({ target }) => [" couldn't delete ", target, ", because the router refused"] },
  "router_backend.change_asked": { say: did("asked the router to change"), details: accountSettings },
  "router_backend.changed": { say: did("changed"), details: accountSettings },
  "router_backend.change_refused": { say: ({ target }) => [" couldn't change ", target, ", because the router refused"], details: accountSettings },
  "router_backend.failover_change_asked": { say: ({ target }) => [" asked the router to change what ", target, " does when it's full"], details: accountSettings },
  "router_backend.failover_changed": { say: ({ target }) => [" changed what ", target, " does when it's full"], details: accountSettings },
  "router_backend.failover_change_refused": { say: ({ target }) => [" couldn't change what ", target, " does when it's full, because the router refused"], details: accountSettings },
  "router_backend.uses_change_asked": { say: () => [" asked the router to change which backend is used for what"], details: accountUses },
  "router_backend.uses_changed": { say: () => [" changed which backend is used for what"], details: accountUses },
  "router_backend.uses_change_refused": { say: () => [" couldn't change which backend is used for what, because the router refused"], details: accountUses },
  "router_backend.key_change_asked": { say: did("asked the router to change the backend of"), details: keyAccount },
  "router_backend.key_changed": { say: did("changed the backend of"), details: keyAccount },
  "router_backend.key_change_refused": { say: ({ target }) => [" couldn't change the backend of ", target, ", because the router refused"], details: keyAccount },
  "router_backend.owner_added": { say: ({ target }) => [" made ", target, " an owner of a model backend"], details: ofAccount },
  "router_backend.owner_removed": { say: ({ target }) => [" removed ", target, " as an owner of a model backend"], details: ofAccount },
  "router_backend.owner_change_asked": { say: ({ target }) => [" asked the router to change the owner of ", target], details: newOwner("Ends with this") },
  "router_backend.owner_changed": { say: ({ target }) => [" changed the owner of ", target], details: newOwner("Ended") },
  "router_backend.owner_change_refused": { say: ({ target }) => [" couldn't change the owner of ", target, ", because the router refused"], details: newOwner("Still on") },
  "router_backend.owner_limit_change_asked": { say: ({ target }) => [" asked the router to change the owner's limit of ", target], details: ownerLimit },
  "router_backend.owner_limit_changed": { say: ({ target }) => [" changed the owner's limit of ", target], details: ownerLimit },
  "router_backend.owner_limit_change_refused": { say: ({ target }) => [" couldn't change the owner's limit of ", target, ", because the router refused"], details: ownerLimit },
  "router_limits.change_asked": { say: () => [` asked to change ${LIMITS}`], details: limits },
  "router_limits.changed": { say: () => [` changed ${LIMITS}`], details: limits },
  "router_voices.change_asked": { say: () => [" asked to change the voices of apps"], details: voices },
  "router_voices.changed": { say: () => [" changed the voices of apps"], details: voices },
  "router_voices.change_refused": { say: () => [" couldn't change the voices of apps, because the router refused"], details: voices },
  "router_limits.change_refused": { say: () => [` couldn't change ${LIMITS}, because the router refused`], details: limits },
};
// What a key for coding was called before there were other kinds.
WORDS["code_key.given"] = WORDS["router_key.given"]!;
WORDS["code_key.taken_off"] = WORDS["router_key.taken_off"]!;

function timeIn(fields: Fields, name: string): string | null {
  const at = new Date(textIn(fields, name) ?? "");
  return Number.isNaN(at.getTime()) ? null : auditTime(at);
}

function weeks(fields: Fields): string | null {
  const changed = Array.isArray(fields.weeks) ? fields.weeks.filter((week) => typeof week === "number") : [];
  return changed.length > 0 ? `week ${list(changed.map(String))}` : null;
}

/** Nothing here for an action without words, so the page can't say what an unknown one did. */
function unknown({ row, fields, target }: About): { parts: AuditPart[]; details: AuditDetail[] } {
  const names = Object.keys(fields).filter((name) => isName(name) && name !== "asked").slice(0, 20);
  const what = isName(row.action) ? spaced(row.action) : "something without a name";
  return { parts: [" did something this page has no words for yet: ", what, ...(target === "" ? [] : [", for ", target])], details: detail("The record also has", names.length > 0 ? names.map(spaced).join(", ") : null) };
}

function targetOf({ targetType, targetId }: AuditRow, fields: Fields, names: AuditNames): AuditPart {
  switch (targetType) {
    case "user":
      return { id: targetId, name: names.people.get(targetId) ?? GONE };
    case "invitation":
      return textIn(fields, "email") ?? textIn(fields, "githubLogin") ?? names.invitations.get(targetId) ?? "someone";
    case "github_login":
      return `${targetId} (on GitHub, without an account then)`;
    case "homework_item":
      return names.items.get(targetId) ?? "homework that's gone";
    case "section":
      return names.sections.get(targetId) ?? "one that's gone";
    case "feature_flag":
      return FLAG_KEY.test(targetId) ? targetId : "one without a name";
    case "cohort":
      return names.cohorts.get(targetId) ?? "a cohort that's gone";
    case "team":
      return textIn(fields, "team") ? `the team ${textIn(fields, "team")}` : "a team";
    case "router_key":
      return notAKey(targetId) ? `the key ${targetId}` : "a key";
    case "partner_backend":
      return shortSchema.safeParse(targetId).success ? `the partner's backend ${targetId}` : "a partner's backend";
    case "router_backend":
      return account(targetId) ? backendName({ id: targetId }) : "a model backend";
    default:
      // The id of something unknown could be anything, so only what kind of thing it is.
      return isName(targetType) && targetType !== "router_limits" && targetType !== "router_voices" && targetType !== "router_backends" ? `${/^[aeiou]/i.test(targetType) ? "an" : "a"} ${spaced(targetType)}` : "";
  }
}

export function toAuditEntry(row: AuditRow, names: AuditNames): AuditEntry {
  const fields = fieldsOf(row.metadata);
  const about: About = { row, fields, names, target: targetOf(row, fields, names) };
  const words = Object.hasOwn(WORDS, row.action) ? WORDS[row.action]! : null;
  const { parts, details } = words ? { parts: words.say(about), details: words.details?.(about) ?? [] } : unknown(about);
  const capital = GONE[0]!.toUpperCase() + GONE.slice(1);
  const nobody = words ? (words.nobody ?? capital) : "The platform or someone whose account is gone";
  const who: AuditPart = row.actorId ? { id: row.actorId, name: names.people.get(row.actorId) ?? capital } : nobody;
  const asked = names.asked.get(textIn(fields, "asked") ?? "");
  return {
    id: row.id,
    at: row.createdAt,
    parts: [who, ...parts],
    details: [...details, ...detail("Asked", asked && auditTime(asked))],
    outcome: isAsking(row.action) ? (names.outcomes.get(row.id) ?? "unknown") : null,
    note: row.note ?? null,
  };
}

/** Every action with words, for the test that goes through them. */
export const AUDIT_ACTIONS = Object.keys(WORDS);
