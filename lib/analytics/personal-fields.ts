// Names that point to a person's own data. Used to keep personal fields out of
// the analytics views (lib/analytics/views.test.ts) and out of event
// properties (lib/events/record.ts). It is a guard, not a proof: reviewers
// still check every new view and event.

/** True when a field or column name looks like it would hold personal data. */
export function looksPersonal(fieldName: string): boolean {
  // A yes/no flag about a field (hasBio, has_linkedin, by_email) carries no value.
  if (FLAG.test(fieldName)) return false;
  return PERSONAL_FIELD.test(fieldName);
}

const FLAG = /^(has|is|by)(_|[A-Z])/;

// "name" is personal unless it names something that is not a person
// (cohort_name, organization_name, event_name). Skills are typed by people, so
// only their count is safe.
const PERSONAL_FIELD =
  /e_?mail|github|(?<!cohort_|organization_|event_)name|bio$|^bio|headline|pronoun|location|address|phone|image|avatar_?key|url$|_url|link$|token|password|secret|ip_?address|user_?agent|birth|ssn|resume|linkedin|^text$|message|comment|free_?text|metadata|skill(?!_?count)/i;
