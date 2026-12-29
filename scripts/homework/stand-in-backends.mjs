// The accounts of the stand-in router (stand-in-router.mjs): made-up amounts, and a simple version of how the
// real router compares what all keys could use with what each account has. Never deployed.

const USES = ["claude", "claude_code", "batch"];
const WORKERS_AI = ["summarize", "embed", "transcribe", "decide", "safety", "image"];
const isAccount = (id) => id.startsWith("anthropic:");
const infinite = (value) => value ?? Infinity;
/** Where one goes on when it's full. One that isn't CTP's (`partner`) needs an Admin's permission and a maximum for that. */
const nextOf = ({ partner, failover = null, failover_max = null, failover_allowed }) => (failover && (!partner || (failover_allowed === true && failover_max !== null)) ? failover : null);
const finite = (value) => (Number.isFinite(value) ? value : null);
/** The lower one of staff's limit and the owner's. */
const holdsOf = ({ limit = null, owner_limit = null }) => finite(Math.min(infinite(limit), infinite(owner_limit)));

export function makeBackends({ keys: every, limitOf }) {
  /** Keys that share their limits spend them once, with everything that any of them can do. */
  const keys = () => every().filter(({ shares }) => !shares).map((key) => {
    const all = [key, ...every().filter(({ shares }) => shares === key.id)];
    return { ...key, scopes: [...new Set(all.filter(({ state }) => state !== "off").flatMap(({ scopes }) => scopes))], state: all.every(({ state }) => state === "off") ? "off" : undefined };
  });
  const first = (id) => every().find((key) => key.id === id)?.shares ?? id;
  let state = {
    backends: {
      "anthropic:main": { limit: 150, warn: 80, failover: "anthropic:ctp", failover_max: 50 },
      "anthropic:ctp": { name: "Example second account", limit: 200 },
      "anthropic:abc": { name: "Example partner", partner: true, limit: 60, owner_limit: 40 },
      "anthropic:own": { name: "Example staff backend", partner: true, limit: 25 },
      "anthropic:left": { name: "Example without an owner", partner: true, limit: 10 },
      "workers-ai": {},
      elevenlabs: { limit: 50_000 },
    },
    uses: Object.fromEntries(USES.map((use) => [use, "anthropic:main"])),
    // Two of the made-up fellows' keys (prisma/seed.ts).
    assigned: { "00000001": "anthropic:abc", "00000003": "anthropic:abc" },
  };
  const used = { "anthropic:main": 21.4, "anthropic:ctp": 3.2, "anthropic:abc": 18.4, "anthropic:own": 4.1, "anthropic:left": 0, "workers-ai": 2.93, elevenlabs: 1200 };

  function sums() {
    const total = Object.fromEntries(Object.keys(state.backends).map((id) => [id, 0]));
    const unlimited = new Set();
    for (const key of keys()) {
      if (key.state === "off") continue;
      const own = state.assigned[key.id];
      const at = (use) => own ?? state.uses[use];
      if (key.scopes.includes("code")) total[at("claude_code")] += limitOf(key, "code");
      if (key.scopes.some((scope) => ["generate", "vision"].includes(scope))) {
        total[at("claude")] += infinite(limitOf(key, "claude_month"));
        if (limitOf(key, "claude_month") === null) unlimited.add(at("claude"));
      }
      for (const name of WORKERS_AI) if (key.scopes.includes(name)) total["workers-ai"] += limitOf(key, name);
      if (key.scopes.includes("speak")) total.elevenlabs += limitOf(key, "speak");
    }
    return Object.fromEntries(
      Object.entries(state.backends).map(([id, { warn = 80, failover_max = null, ...rest }]) => {
        const limit = holdsOf(rest);
        const failover = nextOf({ ...rest, failover_max });
        const other = failover && holdsOf(state.backends[failover]);
        const room = other === null || !failover ? infinite(failover ? failover_max : 0) : Math.max(0, other - total[failover]);
        const most = limit === null ? null : limit + (Number.isFinite(Math.min(room, infinite(failover_max))) ? Math.min(room, infinite(failover_max)) : 0);
        const checked = limit !== null && !unlimited.has(id);
        const over = checked ? Math.max(0, total[id] - most) : 0;
        return [id, { keys_total: finite(total[id]), limit, with_failover: most, checked, over, percent: most && Number.isFinite(total[id]) ? Math.round((total[id] / most) * 1000) / 10 : null, near: checked && !over && total[id] > 0 && total[id] >= (most * (warn ?? 80)) / 100, only_with_failover: checked && !over && total[id] > limit, ...(unlimited.has(id) ? { keys_without_monthly_limit: 1 } : {}) }];
      }),
    );
  }

  /** What a change did: what it takes further over is refused, and the rest are warnings. */
  function compare(before) {
    const over = [];
    const warnings = [];
    for (const [backend, now] of Object.entries(sums())) {
      const was = before[backend];
      const about = { backend, keys_total: now.keys_total, limit: now.limit, with_failover: now.with_failover };
      if (now.limit !== null && was.checked && !now.checked) over.push({ backend, no_monthly_limit: true, limit: now.limit });
      // A lower limit of the account itself is fine.
      else if (now.over > was.over && now.keys_total > (was.keys_total ?? Infinity)) over.push({ ...about, over: now.over });
      else if ((now.keys_total > was.keys_total || now.with_failover !== was.with_failover) && (now.over || now.near || now.only_with_failover)) warnings.push({ ...about, kind: now.over ? "still_over" : now.only_with_failover ? "only_with_failover" : "near", percent: now.percent, ...(now.over ? { over: now.over } : {}) });
    }
    return { over, warnings };
  }

  /** The status when something is wrong with it, or nothing. */
  function set({ backends = {}, uses = {}, keys: assigned = {} }) {
    for (const [id, change] of Object.entries(backends)) {
      if (!state.backends[id]) return 400;
      const was = state.backends[id];
      const next = { ...was, ...change };
      // With another owner, or without the permission, the failover goes too, unless this change sets it again.
      const moved = (was.owner ?? null) !== (next.owner ?? null) || (was.partner === true) !== (next.partner === true);
      const gone = [...(moved ? ["failover_allowed"] : []), ...(moved || (next.partner && !next.failover_allowed) ? ["failover", "failover_max"] : []), ...(was.partner && !next.partner ? ["owner"] : [])];
      for (const name of gone) if (!(name in change)) delete next[name];
      state.backends[id] = next;
    }
    for (const [use, id] of Object.entries(uses)) state.uses[use] = id ?? "anthropic:main";
    for (const [asked, id] of Object.entries(assigned)) {
      const key = first(asked);
      if (id !== null && !keys().some((one) => one.id === key)) return 404;
      if (id === null) delete state.assigned[key];
      else state.assigned[key] = id;
    }
    const partner = (id) => state.backends[id]?.partner === true;
    const wrong = Object.values(state.uses).some(partner) || Object.entries(state.backends).some(([id, { failover, failover_max = null, failover_allowed, owner }]) => (partner(id) ? (failover_allowed && !owner) || (failover && (!failover_allowed || failover_max === null)) : failover_allowed || owner) || (failover && partner(failover)));
    return wrong ? 400 : undefined;
  }

  function show() {
    const now = new Date();
    const [start, end] = [0, 1].map((more) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + more, 1));
    const all = sums();
    const list = Object.entries(state.backends).map(([id, { name = null, partner = false, limit = null, owner_limit = null, warn, failover = null, failover_max = null, owner = null, failover_allowed = false }]) => {
      const holds = holdsOf({ limit, owner_limit });
      const out = holds === null ? Infinity : start + ((now - start) * holds) / (used[id] ?? 0);
      return {
        ...all[id], id, name, unit: id === "elevenlabs" ? "credits" : "usd", ready: true, uses: USES.filter((use) => state.uses[use] === id), limit, owner_limit, holds, warn: warn ?? 80, used: used[id] ?? 0, runs_out: out < end ? new Date(out).toISOString() : null,
        ...(isAccount(id) ? { partner, keys: every().map((key) => key.id).filter((key) => state.assigned[first(key)] === id), failover, failover_max, failover_ready: failover !== null, owner, failover_allowed, failover_used: failover ? (id === "anthropic:own" ? 3.2 : 0) : 0 } : {}),
      };
    });
    return { backends: list, uses: state.uses, changed: null };
  }

  const save = () => {
    const before = structuredClone(state);
    return () => void (state = before);
  };
  /** For the file of the practice router. */
  const now = () => state;
  const start = (saved) => void (state = { ...state, ...saved });
  return { sums, compare, set, show, save, now, start };
}

/** The use of an account by day and key: six of the made-up fellows (prisma/seed.ts), every day the same. */
export function usageReport(params) {
  const today = Date.parse(params.get("to") ?? new Date().toISOString().slice(0, 10));
  const days = Math.round((today - Date.parse(params.get("from"))) / 86_400_000) + 1;
  // For the billing report.
  if (params.get("by") === "backend,model") {
    const rows = [["anthropic:main", "code", 61.4], ["anthropic:main", "generate", 12.25], ["anthropic:main", "batch", 1.8]].map(([backend, model, usd]) => ({ backend, model, requests: 90 * days, errors: days, est_usd: (usd / 30) * days }));
    rows.push({ backend: "workers-ai", model: "transcribe", requests: 20 * days, errors: 0, est_usd: 0.02 * days, elevenlabs_credits: 0 }, { backend: "elevenlabs", model: "speak", requests: 15 * days, errors: 0, est_usd: 0, elevenlabs_credits: 900 * days });
    return { source: "d1", since: "2026-01-01", by: ["backend", "model"], total: {}, rows };
  }
  const rows = Array.from({ length: days }, (_, back) => new Date(today - back * 86_400_000).toISOString().slice(0, 10)).flatMap((day) => [1, 2, 3, 4, 5, 6].map((key) => ({ day, key: `code-${key}`, key_id: `0000000${key}`, requests: 4 * key, errors: 0, est_usd: key / 25 })));
  const sum = (name) => rows.reduce((all, row) => all + row[name], 0);
  return { source: "d1", since: "2026-01-01", by: ["day", "key"], total: { requests: sum("requests"), errors: 0, est_usd: sum("est_usd") }, rows };
}
