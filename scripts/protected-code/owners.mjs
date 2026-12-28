// Reads .github/CODEOWNERS: who owns a file, and the "Protected" part with its notes on
// what anyone may use (docs/protected-code.md).

const PROTECTED = /^# --- Protected\b/;

/** GitHub's patterns: like .gitignore, but `dir/*` stops at the files right inside. */
export function patternFor(path) {
  const anchored = path.replace(/\/$/, "").includes("/");
  let source = path.replace(/^\//, "").replace(/\/$/, "").replace(/[.+^${}()|[\]\\]/g, "\\$&");
  source = source.replace(/\*\*\/|\*\*|\*|\?/g, (star) => ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]" })[star]);
  const inside = path.endsWith("/") ? "/.*" : path.endsWith("*") ? "" : "(?:/.*)?";
  return new RegExp(`^${anchored ? "" : "(?:.*/)?"}${source}${inside}$`);
}

const words = (text) => text.trim().split(/\s+/).filter(Boolean);

/** Everything the check knows about what's protected comes from this one text. */
export function readOwners(text) {
  const rules = [];
  let inProtected = false;
  for (const line of text.split("\n")) {
    if (PROTECTED.test(line)) inProtected = true;
    const note = /^#\s+(open|checks|rules|methods|spreads):\s*(.*)$/.exec(line);
    if (note && inProtected) {
      const [, kind, names] = note;
      const rule = rules.at(-1);
      // The notes in the explanation at the top belong to no path.
      if (rule?.isProtected) for (const name of words(names)) rule[kind].add(name);
      continue;
    }
    const code = line.replace(/#.*$/, "").trim();
    if (!code) continue;
    const [path, ...owners] = words(code);
    rules.push({ path, owners: owners.map((owner) => owner.replace(/^@/, "")), pattern: patternFor(path), isProtected: inProtected, open: new Set(), checks: new Set(), rules: new Set(), methods: new Set(), spreads: new Set() });
  }

  const ruleFor = (file) => rules.findLast(({ pattern }) => pattern.test(file));
  const protectedRules = rules.filter(({ isProtected, owners }) => isProtected && owners.length > 0);
  return {
    rules,
    ownersOf: (file) => ruleFor(file)?.owners ?? [],
    /** Whether other teams rely on a file, so it has an owner: the "Shared" part or the protected one. */
    isShared: (file) => (ruleFor(file)?.owners.length ?? 0) > 0,
    /** The rule of a protected file, or null for any other. */
    protectedBy: (file) => {
      const rule = ruleFor(file);
      return rule?.isProtected && rule.owners.length > 0 ? rule : null;
    },
    /** Who can say yes to protected code. */
    reviewers: [...new Set(protectedRules.flatMap(({ owners }) => owners))],
    /** Where protected routes answer, like /api/admin/. */
    addresses: protectedRules.map(({ path }) => /^\/app(\/api\/.+\/)$/.exec(path)?.[1]).filter(Boolean),
  };
}
