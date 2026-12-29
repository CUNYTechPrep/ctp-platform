// What each entry of the audit log is about: a track's fellows, a cohort, a model backend. It's saved with the
// entry, as it was then. Whoever reads the log gets the entries of what they look after, and an Admin gets all.
// An entry without any is for Admins. So are the ones from before this was saved.
//
// Pure: lib/admin/write-audit.ts looks up what's behind the ids.

import { can, fellowsOf, TRACKS, type TrackName, type Who } from "../permissions";
import { fieldsOf, textIn, textsIn } from "./audit-words";

export const trackScope = (track: TrackName) => `track:${track}`;
export const accountScope = (backend: string) => `account:${backend}`;
export const cohortScope = (cohortId: string) => `cohort:${cohortId}`;
/** Every entry about a cohort has this one too. */
export const COHORTS = "cohorts";

export type Reach = { /** An Admin reads everything. */ all: true } | { all: false; /** An entry with any of these. */ scopes: string[] };

/** What someone reads of the log. Without `audit.view` it's nothing. */
export function reachOf(who: Who): Reach {
  if (can(who, "audit.all")) return { all: true };
  if (!can(who, "audit.view")) return { all: false, scopes: [] };
  return { all: false, scopes: [...TRACKS.filter((track) => can(who, fellowsOf(track))).map(trackScope), ...(can(who, "cohorts.manage") ? [COHORTS] : [])] };
}

export type Written = { action: string; targetType: string; targetId: string; metadata?: unknown };
/** What's behind the ids of the entries that are written together. */
export type Behind = {
  /** The tracks that each fellow is in now, null for a place without one. Someone who isn't a fellow isn't in it. */
  fellows: ReadonlyMap<string, readonly (TrackName | null)[]>;
  /** Whose key it is, and the accounts it has of its own. */
  keys: ReadonlyMap<string, { userId: string | null; accounts: readonly string[]; /** The track of the team that owns it. */ team?: TrackName | null }>;
  /** The tracks of the teams that entries are about. */
  teams?: ReadonlyMap<string, TrackName>;
  /** The tracks of the sections and the homework that entries are about, by id. */
  taught?: ReadonlyMap<string, TrackName>;
  invitations: ReadonlyMap<string, { cohortId: string | null; fellow: boolean }>;
};

const isTrack = (value: unknown): value is TrackName => TRACKS.some((track) => track === value);
/** A fellow without a track is for the staff of either. */
export const forTracks = (tracks: readonly (TrackName | null)[]) => {
  const picked = tracks.filter(isTrack);
  return (picked.length > 0 ? picked : tracks.length > 0 ? TRACKS : []).map(trackScope);
};

/** The router's id of the key an entry is about. */
export const keyIn = ({ targetType, targetId, metadata }: Written) => (targetType === "router_key" ? targetId : (textIn(fieldsOf(fieldsOf(metadata).platform), "routerId") ?? textIn(fieldsOf(metadata), "routerId")));

export function scopesOf(entry: Written, { fellows, keys, teams, taught, invitations }: Behind): string[] {
  const { action, targetType, targetId } = entry;
  const fields = fieldsOf(entry.metadata);
  const kind = action.slice(0, action.indexOf("."));
  const key = keys.get(keyIn(entry) ?? "");
  const fellow = (userId: string | null | undefined) => forTracks(fellows.get(userId ?? "") ?? []);
  const target = targetType === "user" ? fellow(targetId) : [];
  const cohorts = (ids: (string | null)[]) => {
    const known = ids.filter((id) => id !== null);
    return known.length > 0 ? [COHORTS, ...known.map(cohortScope)] : [];
  };
  const all = ((): string[] => {
    switch (kind) {
      case "router_backend": {
        const [set, uses, platform] = [fieldsOf(fields.set), fieldsOf(fields.uses), fieldsOf(fields.platform)];
        const named = [targetType === "router_backend" ? targetId : null, textIn(fields, "backend"), textIn(set, "failover"), textIn(platform, "backend"), ...Object.keys(uses).map((use) => textIn(uses, use)), ...(key?.accounts ?? [])];
        return named.filter((id) => id !== null).map(accountScope);
      }
      case "router_key": {
        // A team that had it until now isn't behind the key anymore, and the entry is about it.
        const team = targetType === "team" ? teams?.get(targetId) : null;
        return [...(targetType === "user" ? target : fellow(key?.userId)), ...(team ? [trackScope(team)] : []), ...(key?.team ? [trackScope(key.team)] : []), ...(key?.accounts ?? []).map(accountScope)];
      }
      case "homework":
      case "section":
      case "excuse":
      case "attendance":
      case "share_flag":
      {
        // One that's gone is from before there was homework for another track.
        const about = [targetId, textIn(fields, "itemId"), textIn(fields, "sectionId")].flatMap((id) => (id ? (taught?.get(id) ?? []) : []));
        return about.length > 0 ? about.map(trackScope) : [trackScope("WEB_DEV")];
      }
      case "badge":
        return target;
      case "class_docs":
      case "evidence":
        // The track in the entry itself. For evidence that's where the entry was, wherever the fellow is now.
        return isTrack(fields.track) ? [trackScope(fields.track)] : [];
      case "cohort": {
        // Someone who was just taken out isn't in it anymore, so the entry says what they were in.
        const said = ["track", "fall", "spring", "from", "to"].filter((name) => name in fields).map((name) => fields[name]);
        const about = targetType === "cohort" ? [] : said.length > 0 ? forTracks(said.map((track) => (isTrack(track) ? track : null))) : target;
        return [...cohorts([targetType === "cohort" ? targetId : textIn(fields, "cohortId")]), ...about];
      }
      case "team":
        return [...cohorts([textIn(fields, "cohortId")]), ...(isTrack(fields.track) ? [trackScope(fields.track)] : [])];
      case "invitation": {
        // What someone on staff may do is for Admins.
        if (["gives", "from", "to"].some((name) => textsIn(fields, name).length > 0)) return [];
        const invitation = invitations.get(targetId);
        const cohort = cohorts([textIn(fields, "cohortId") ?? invitation?.cohortId ?? null]);
        return cohort.length === 0 && (invitation?.fellow || fields.role === "FELLOW") ? [COHORTS] : cohort;
      }
      case "user":
        // What someone on staff may do is for Admins, also when they're a fellow too.
        return action === "user.staff_access_changed" ? [] : [...target, ...cohorts([textIn(fields, "cohortId"), ...textsIn(fields, "cohorts")])];
      default:
        return [];
    }
  })();
  return [...new Set(all)];
}
