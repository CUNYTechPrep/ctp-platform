import { describe, expect, it } from "vitest";

import type { RouterUsageRow } from "./router-usage";
import { groupHref, lineHref, openedFrom, sortHref, toUsageFilters, USAGE_GROUPS, usageHref, usageTable, type UsageGroup } from "./usage-table";

const row = (keyId: string, model: string, tokensIn: number, tokensCached: number | null = null): RouterUsageRow => ({ keyId, keyName: `key-${keyId}`, model, used: { requests: 1, tokensIn, tokensOut: 0, tokensCached, tokensStored: null, cachedOf: tokensCached === null ? 0 : tokensIn, people: 0 } });
const rows = [row("a", "code", 10, 5), row("b", "generate", 30), row("a", "generate", 5, 0), row("c", "generate", 1)];
const people = [{ id: "ana", name: "Ana", handle: "ana", as: "Fellow" as const, keys: ["a", "b"], mine: true }];
const lines = (params: Record<string, string>) => usageTable(rows, people, toUsageFilters(params)).lines.map(({ name }) => name);

describe("the choices in the address", () => {
  it("are read back the way they were written, and a wrong one is the default", () => {
    const filters = toUsageFilters({ days: "7", by: "key", model: "code", person: "ana", key: "a", sort: "name", order: "desc" });
    expect(toUsageFilters(Object.fromEntries(new URL(usageHref(filters), "https://ctp.example").searchParams))).toEqual(filters);
    expect(toUsageFilters({ days: "8", by: "constructor", sort: "nope", order: "up" })).toEqual(toUsageFilters({}));
    expect(usageHref(toUsageFilters({}))).toBe("/admin/tokens/usage?days=30");
    expect(toUsageFilters({ model: ["code", "generate"] }).model).toBe("code");
  });

  it("sort names from A and amounts from the biggest, and the other way the second time", () => {
    const first = toUsageFilters({});
    expect(sortHref(first, "name")).toBe("/admin/tokens/usage?days=30&sort=name");
    expect(sortHref(toUsageFilters({ sort: "name" }), "name")).toBe("/admin/tokens/usage?days=30&sort=name&order=desc");
    expect(sortHref(first, "tokens")).toBe("/admin/tokens/usage?days=30&sort=tokens&order=asc");
    expect(sortHref(toUsageFilters({ sort: "tokens", order: "asc" }), "tokens")).toBe("/admin/tokens/usage?days=30");
  });
});

describe("what's in a line", () => {
  const read = (href: string) => toUsageFilters(Object.fromEntries(new URL(href, "https://ctp.example").searchParams));
  const into = (params: Record<string, string>, id: string) => lineHref(toUsageFilters(params), id);

  it("is the keys for a model or a person, and the models for a key", () => {
    expect(into({ days: "7", sort: "out" }, "summarize")).toBe("/admin/tokens/usage?days=7&by=key&model=summarize&sort=out");
    expect(into({ by: "person" }, "ana")).toBe("/admin/tokens/usage?days=30&by=key&person=ana");
    expect(into({ by: "key" }, "a")).toBe("/admin/tokens/usage?days=30&key=a");
    const inside = (params: Record<string, string>, id: string) => usageTable(rows, people, read(into(params, id))).lines.map(({ name }) => name);
    expect(inside({}, "generate")).toEqual(["key-b", "key-a", "key-c"]);
    expect(inside({ by: "person" }, "ana")).toEqual(["key-b", "key-a"]);
    expect(inside({ by: "key" }, "a")).toEqual(["code", "generate"]);
  });

  it("keeps a filter that still says something: a person's keys for one model, but every model of one key", () => {
    expect(into({ person: "ana", by: "model" }, "generate")).toBe("/admin/tokens/usage?days=30&by=key&model=generate&person=ana");
    expect(into({ model: "generate", person: "ana" }, "a")).toBe("/admin/tokens/usage?days=30&person=ana&key=a");
  });

  it("is what a filter for that line gives, at the same address", () => {
    for (const by of Object.keys(USAGE_GROUPS)) expect(usageHref(toUsageFilters({ by, [by]: "a", days: "7" }))).toBe(into({ by, days: "7" }, "a"));
    // Another table than the filter's own stays as it was picked.
    expect(toUsageFilters({ by: "person", model: "code" }).by).toBe("person");
    expect(toUsageFilters({ by: "model", person: "ana" }).by).toBe("model");
  });

  it("goes back to every line, one step at a time", () => {
    const back = (href: string) => groupHref(read(href), openedFrom(read(href))!);
    expect(openedFrom(toUsageFilters({}))).toBeNull();
    expect(back(into({}, "code"))).toBe("/admin/tokens/usage?days=30");
    expect(back(into({ by: "person", days: "7" }, "ana"))).toBe("/admin/tokens/usage?days=7&by=person");
    expect(back(into({ model: "generate", person: "ana" }, "a"))).toBe("/admin/tokens/usage?days=30&by=key&person=ana");
  });

  it("has one address for each view, whatever is picked together", () => {
    for (const by of Object.keys(USAGE_GROUPS) as UsageGroup[]) {
      for (let picks = 0; picks < 8; picks += 1) {
        const filters = toUsageFilters({ by, model: picks & 1 ? "code" : "", person: picks & 2 ? "ana" : "", key: picks & 4 ? "a" : "" });
        expect(read(usageHref(filters))).toEqual(filters);
        for (const group of Object.keys(USAGE_GROUPS) as UsageGroup[]) expect(read(groupHref(filters, group)).by).toBe(group);
      }
    }
  });
});

describe("the table", () => {
  it("has a line for each model, person or key", () => {
    expect(lines({})).toEqual(["generate", "code"]);
    expect(lines({ by: "person" })).toEqual(["Ana", "Not linked to anyone"]);
    expect(lines({ by: "key" })).toEqual(["key-b", "key-a", "key-c"]);
  });

  it("counts only what was picked, and still offers the rest", () => {
    const { lines: one, all, choices } = usageTable(rows, people, toUsageFilters({ person: "ana", model: "generate", by: "key" }));
    expect(one.map(({ name, used }) => [name, used.tokensIn])).toEqual([["key-b", 30], ["key-a", 5]]);
    expect(all.tokensIn).toBe(35);
    expect([choices.models, choices.people, choices.keys].map((list) => list.map(({ value }) => value))).toEqual([["code", "generate"], ["ana", "none"], ["a", "b", "c"]]);
    expect(lines({ person: "none" })).toEqual(["generate"]);
    expect(lines({ key: "nobody" })).toEqual([]);
  });

  it("counts a team's key for the team, and says for which of its sites", () => {
    const owners = [...people.map((person) => ({ ...person, keys: ["a"] })), { id: "owls", name: "Night Owls", handle: "C12, Spring", as: "Team" as const, keys: ["b"], environments: { b: "STAGING" as const }, mine: true }];
    const by = (group: string) => usageTable(rows, owners, toUsageFilters({ by: group }));
    expect(by("person").lines.map(({ name, more, used }) => [name, more, used.tokensIn])).toEqual([["Night Owls (team)", "C12, Spring", 30], ["Ana", undefined, 15], ["Not linked to anyone", undefined, 1]]);
    expect(by("key").lines[0]).toMatchObject({ name: "key-b", more: "Night Owls (team), staging" });
    expect(by("key").choices.people).toContainEqual({ value: "owls", text: "Night Owls (team), C12, Spring" });
  });

  it("tells two keys with the same name apart", () => {
    const twins = [{ ...row("a", "code", 2), keyName: "test" }, { ...row("b", "code", 1), keyName: "test" }];
    const { lines: both, choices } = usageTable(twins, [], toUsageFilters({ by: "key" }));
    expect(both.map(({ name }) => name)).toEqual(["test (a)", "test (b)"]);
    expect(choices.keys.map(({ text }) => text)).toEqual(["test (a)", "test (b)"]);
  });

  it("keeps what wasn't reported last in both orders", () => {
    expect(lines({ by: "key", sort: "cached" })).toEqual(["key-a", "key-b", "key-c"]);
    expect(lines({ by: "key", sort: "cached", order: "asc" })).toEqual(["key-a", "key-b", "key-c"]);
    expect(lines({ by: "key", sort: "in", order: "asc" })).toEqual(["key-c", "key-a", "key-b"]);
  });
});
