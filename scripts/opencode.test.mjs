// What coding agents get from this repo (docs/opencode.md).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const config = JSON.parse(read("opencode.json"));

/** Like OpenCode: the last rule that matches the whole value decides. */
const effectOf = (action, value) =>
  config.permissions.findLast((rule) => rule.action === action && new RegExp(`^${rule.resource.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*").replaceAll("?", ".")}$`, "s").test(value))?.effect;

describe("opencode.json", () => {
  it("takes the address and the key from the person's environment", () => {
    expect(config.providers.ctp.settings).toEqual({ baseURL: "{env:CTP_CODING_URL}", apiKey: "{env:CTP_CODING_KEY}" });
    expect(read("opencode.json").match(/https?:\/\/[^"]+/g)).toEqual(["https://opencode.ai/config.json"]);
    for (const name of ["CTP_CODING_URL", "CTP_CODING_KEY"]) expect(read("docs/opencode.md")).toContain(`export ${name}=`);
  });

  it("starts with a model that it has", () => {
    const [provider, model] = config.model.split("/");
    expect(config.providers[provider].models).toHaveProperty(model);
  });

  it("doesn't share conversations", () => expect(config.share).toBe("disabled"));

  it.each([".env", ".env.local", "scripts/.env", ".dev.vars", ".dev.vars.staging"])("doesn't open %s, and asks before a change", (path) => {
    expect(effectOf("read", path)).toBe("deny");
    expect(effectOf("edit", path)).toBe("ask");
  });
  it.each(["package.json", "opencode.json", "lib/opencode.jsonc", ".opencode/opencode.json", "lib/.opencode/plugins/a.ts", ".git/config", ".git/hooks/pre-commit", ".oxlintrc.json", "lib/.oxlintrc.jsonc"])("asks before a change to %s", (path) => expect(effectOf("edit", path)).toBe("ask"));
  it.each([".env.example", ".dev.vars.example"])("opens %s", (path) => expect(effectOf("read", path)).toBe("allow"));

  it.each(["rm -rf lib", "git push", "git diff --no-index a b", "pnpm run deploy", "pnpm test", "pnpm lint --fix", "cat .env", "curl example.com"])("asks before %s", (command) => expect(effectOf("shell", command)).toBe("ask"));

  // A rule for a search sees what it looks for, and never in which file.
  it.each([["grep", "SECRET"], ["webfetch", "https://example.com/"], ["execute", "*"]])("asks before every %s", (action, value) => expect(effectOf(action, value)).toBe("ask"));

  it("runs only commands that the guide names without asking", () => {
    const allowed = config.permissions.filter(({ action, effect }) => action === "shell" && effect === "allow").map(({ resource }) => resource);
    const { scripts } = JSON.parse(read("package.json"));
    for (const command of allowed) {
      expect(command).not.toContain("*");
      expect(read("docs/opencode.md")).toContain(`\`${command}\``);
      if (command.startsWith("pnpm ")) expect(scripts).toHaveProperty(command.slice(5));
    }
  });
});

it("gives Claude Code the same guide", () => expect(read("CLAUDE.md").split("\n")[0]).toBe("@AGENTS.md"));
