// The made-up router's list of models, and the change of what a key works for (stand-in-router.mjs). Never deployed.

const UNITS = { speak: "credits" };
const MODELS = ["code", "generate", "vision", "summarize", "image", "speak", "transcribe", "embed", "decide", "safety"];

/** Answers GET /admin/models and PUT /admin/keys/<id>/scopes. False for any other request. */
export function answerModels(request, response, { path, check, body, keys }) {
  const key = /^\/admin\/keys\/([\w-]+)\/scopes$/.exec(path);
  const list = path === "/admin/models" && request.method === "GET";
  if (!list && !(key && request.method === "PUT")) return false;
  const answer = (status, value) => (response.writeHead(status).end(JSON.stringify(value)), true);
  if (!request.headers.authorization?.startsWith("Bearer ")) return answer(401, {});
  if (list) return answer(200, { models: MODELS.map((scope) => ({ scope, description: "Made up", unit: UNITS[scope] ?? "usd", limits: [scope] })) });
  const one = keys.find(({ id }) => id === key[1]);
  if (!one) return answer(404, {});
  let scopes;
  try {
    ({ scopes } = JSON.parse(body));
  } catch {
    return answer(400, {});
  }
  if (!Array.isArray(scopes) || scopes.some((name) => !MODELS.includes(name))) return answer(400, {});
  const before = one.scopes;
  if (!check) one.scopes = MODELS.filter((name) => scopes.includes(name));
  return answer(200, { id: one.id, name: one.name, scopes: MODELS.filter((name) => scopes.includes(name)), before, warnings: [], ...(check ? { check: true } : {}) });
}
