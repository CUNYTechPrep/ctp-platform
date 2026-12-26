// The accounts of the stand-in router (stand-in-router.mjs): made-up amounts, and a simple version of how the
// real router compares what all keys could use with what each account has. Never deployed.

const USES = ["claude", "claude_code", "batch"];
const WORKERS_AI = ["summarize", "embed", "transcribe", "decide", "safety", "image"];
const isAccount = (id) => id.startsWith("anthropic:");
const infinite = (value) => value ?? Infinity;
const finite = (value) => (Number.isFinite(value) ? value : null);
/** The lower one of staff's limit and the owner's. */
const holdsOf = ({ limit = null, owner_limit = null }) => finite(Math.min(infinite(limit), infinite(owner_limit)));

export function makeBackends({ keys, limitOf }) {
  let state = {
    backends: {
      "anthropic:main": { limit: 150, warn: 80, failover: "anthropic:ctp", failover_max: 50 },
      "anthropic:ctp": { name: "Example second account", limit: 200 },
      "anthropic:abc": { name: "Example partner", partner: true, limit: 60, owner_limit: 40 },
      "workers-ai": {},
      elevenlabs: { limit: 50_000 },
    },
    uses: Object.fromEntries(USES.map((use) => [use, "anthropic:main"])),
    // Two of the made-up fellows' keys (prisma/seed.ts).
    assigned: { "00000001": "anthropic:abc", "00000003": "anthropic:abc" },
  };
  const used = { "anthropic:main": 21.4, "anthropic:ctp": 3.2, "anthropic:abc": 18.4, "workers-ai": 2.93, elevenlabs: 1200 };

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
      Object.entries(state.backends).map(([id, { warn = 80, failover = null, failover_max = null, ...rest }]) => {
        const limit = holdsOf(rest);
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
      state.backends[id] = { ...state.backends[id], ...change };
    }
    for (const [use, id] of Object.entries(uses)) state.uses[use] = id ?? "anthropic:main";
    for (const [key, id] of Object.entries(assigned)) {
      if (id !== null && !keys().some((one) => one.id === key)) return 404;
      if (id === null) delete state.assigned[key];
      else state.assigned[key] = id;
    }
    const partner = (id) => state.backends[id]?.partner === true;
    const wrong = Object.values(state.uses).some(partner) || Object.entries(state.backends).some(([id, { failover }]) => failover && (partner(id) || partner(failover)));
    return wrong ? 400 : undefined;
  }

  function show() {
    const now = new Date();
    const [start, end] = [0, 1].map((more) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + more, 1));
    const all = sums();
    const list = Object.entries(state.backends).map(([id, { name = null, partner = false, limit = null, owner_limit = null, warn, failover = null, failover_max = null }]) => {
      const holds = holdsOf({ limit, owner_limit });
      const out = holds === null ? Infinity : start + ((now - start) * holds) / used[id];
      return {
        ...all[id], id, name, unit: id === "elevenlabs" ? "credits" : "usd", ready: true, uses: USES.filter((use) => state.uses[use] === id), limit, owner_limit, holds, warn: warn ?? 80, used: used[id], runs_out: out < end ? new Date(out).toISOString() : null,
        ...(isAccount(id) ? { partner, keys: Object.keys(state.assigned).filter((key) => state.assigned[key] === id), failover, failover_max, failover_ready: failover !== null } : {}),
      };
    });
    return { backends: list, uses: state.uses, changed: null };
  }

  const save = () => {
    const before = structuredClone(state);
    return () => void (state = before);
  };
  return { sums, compare, set, show, save };
}

/** The spending of an account by day and model, with nothing about the keys. The same amounts every time. */
export function usageReport(params) {
  const days = Number(params.get("days") ?? 7);
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  const rows = Array.from({ length: days }, (_, back) => days - 1 - back).flatMap((back) => {
    const day = new Date(today - back * 86_400_000).toISOString().slice(0, 10);
    const part = (model, usd) => ({ day, model, requests: Math.round(usd * 12), errors: 0, tokens_in: Math.round(usd * 90_000), tokens_out: Math.round(usd * 4000), est_usd: usd });
    return back % 7 === 6 ? [] : [part("code", 0.4 + ((back * 7) % 11) / 10), ...(back % 3 === 0 ? [part("generate", 0.12)] : [])];
  });
  const sum = (name) => rows.reduce((all, row) => all + row[name], 0);
  return { source: "d1", since: rows[0]?.day ?? null, days, by: ["day", "model"], total: { requests: sum("requests"), errors: 0, tokens_in: sum("tokens_in"), tokens_out: sum("tokens_out"), est_usd: sum("est_usd") }, rows };
}
