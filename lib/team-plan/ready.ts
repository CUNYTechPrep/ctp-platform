// What a team has before its sprint starts, in one line each. Only an empty role holds a start back. Pure, for the page and the stories.

import { firstNames } from "../attendance/marks";
import { allOf } from "./sprint";
import { pointsIn } from "./sizes";
import type { OwnSprint } from "./sprints";

const LIST = new Intl.ListFormat("en");
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

export type Ready = { id: "goal" | "work" | "roles"; name: string; done: boolean; says: string; /** What to press when it isn't done. */ todo: string };

/** How a team's page calls its people: by their first name, unless two have the same. */
export const calledOf = (people: readonly { member: string; name: string }[]) => {
  const short = new Map(firstNames(people.map(({ member, name }) => ({ userId: member, name }))).map(({ userId, name }) => [userId, name]));
  return (member: string | null, name: string) => (member === null ? name : (short.get(member) ?? name));
};

export function readyToStart({ plan, work, roles, out, people, needs }: Pick<OwnSprint, "plan" | "work" | "roles" | "out" | "people" | "needs">): Ready[] {
  const called = calledOf(people);
  const goal = plan?.text.goal ?? "";
  return [{ id: "goal", name: "Goal", done: goal !== "", says: goal || "You haven't written one yet.", todo: "Write the goal" }, ...(work ? [workOf(allOf(work))] : []), rolesOf()];

  function workOf(issues: ReturnType<typeof allOf>): Ready {
    // Without a GitHub account we can't know what someone has.
    const known = people.filter(({ linked }) => linked);
    const idle = known.filter(({ member }) => !issues.some(({ who }) => who.some((one) => one.member === member))).map(({ member, name }) => called(member, name));
    const free = issues.filter(({ nobody, done }) => nobody && !done).length;
    const count = `${some(issues.length, "issue")}, ${some(pointsIn(issues), "point")}`;
    const then = idle.length > 0 ? `. ${LIST.format(idle)} ${idle.length === 1 ? "has" : "have"} nothing yet.` : free > 0 ? `. Nobody has ${free === 1 ? "one" : free} of them yet.` : known.length < people.length ? "." : ", and everyone has something.";
    return { id: "work", name: "Work", done: issues.length > 0, says: issues.length === 0 ? "No issue is in this sprint yet." : `${count}${then}`, todo: "Pick the work" };
  }

  function rolesOf(): Ready {
    const empty = roles.filter(({ holder }) => !holder?.member).map(({ name }) => name);
    const seated = out.flatMap(({ holder }) => (holder?.member ? [holder.member] : []));
    const has = (member: string) => roles.some(({ holder }) => holder?.member === member);
    if (empty.length > 0) {
      const none = people.filter(({ member }) => !has(member) && !seated.includes(member)).map(({ member, name }) => called(member, name));
      return { id: "roles", name: "Roles", done: false, says: `${LIST.format(empty)} ${empty.length === 1 ? "is" : "are"} still empty${none.length > 0 ? `, and ${LIST.format(none)} ${none.length === 1 ? "has" : "have"} nothing yet` : ""}.`, todo: "Fill the roles" };
    }
    const each = roles.map(({ name, holder }, at) => `${called(holder!.member, holder!.name)} ${at === 0 ? "is" : "has"} ${name}`);
    const sits = out.flatMap(({ holder }) => (holder?.member ? [called(holder.member, holder.name)] : []));
    return { id: "roles", name: "Roles", /** Someone can have one too many, or one that isn't their turn, after somebody joined or left. */ done: !needs, says: `${LIST.format(each)}.${sits.length > 0 ? ` ${LIST.format(sits)} ${sits.length === 1 ? "sits" : "sit"} out.` : ""}`, todo: "Change the roles" };
  }
}
