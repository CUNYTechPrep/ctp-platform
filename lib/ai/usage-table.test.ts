import { describe, expect, it } from "vitest";

import type { RouterUsageRow } from "./router-usage";
import { sortHref, toUsageFilters, usageHref, usageTable } from "./usage-table";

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
