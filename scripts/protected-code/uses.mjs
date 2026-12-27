// Finds what a version of the code does that matters here: which protected things it uses,
// where it asks who someone is, and which routes don't ask (docs/protected-code.md).
//
// Names are followed with TypeScript, so another name, a file in between, `import * as`
// or `await import()` changes nothing.

import { propertyOf, RAW, READS, WRITES } from "./tables.mjs";

const TEST = /\.test\.\w+$/;
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
/** Node's own modules that can't reach a file, a process or the network. */
const HARMLESS_NODE = new Set(["assert", "buffer", "crypto", "events", "path", "querystring", "string_decoder", "url", "util"]);
const NODE = new Set("async_hooks child_process cluster dgram diagnostics_channel dns fs http http2 https inspector module net os perf_hooks process readline repl stream sys tls tty v8 vm wasi worker_threads zlib".split(" "));
/** Packages that open the database or sign people in. The app has them behind lib/db.ts and lib/auth. */
const POWERFUL = /^(@prisma\/|@neondatabase\/|pg($|[-/])|better-auth($|\/)|prisma($|\/))/;
const REACHES_OUT = new Set(["XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "importScripts", "WebTransport", "RTCPeerConnection"]);
const RUNS_TEXT = new Set(["eval", "Function", "Worker", "SharedWorker"]);
const RAW_HTML = new Set(["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "srcDoc", "dangerouslySetInnerHTML", "createContextualFragment", "setHTMLUnsafe"]);
const EXITS = new Set(["notFound", "redirect", "permanentRedirect", "forbidden", "unauthorized"]);
const GLOBAL_OBJECTS = new Set(["globalThis", "window", "self", "global", "top", "parent"]);
/** Waiting for these before a check is fine. */
const FINE_BEFORE = /^await (params|searchParams|props \. (params|searchParams)|headers \( \)|cookies \( \)|readJson \(.*\)|request \. (json|formData|text) \( \))$/;

/**
 * @param loaded What load() gives back for this version.
 * @param owners What readOwners() gives back for main.
 */
export function scan(ts, { program, checker, code, tables, resolve, clientFile }, owners) {
  const uses = [];
  const checks = [];
  const entries = [];
  const S = ts.SyntaxKind;
  const libs = new Set(program.getSourceFiles().filter((file) => program.isSourceFileDefaultLibrary(file)));
  const tableOf = new Map([...tables.keys()].map((name) => [propertyOf(name), name]));

  // --- Names ---------------------------------------------------------------

  const unalias = (symbol) => (symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
  const exported = new Map();
  for (const path of code.keys()) {
    if (!owners.protectedBy(path) || TEST.test(path)) continue;
    const module = checker.getSymbolAtLocation(program.getSourceFile(path));
    if (!module) continue;
    exported.set(module, { path, name: "*" });
    for (const symbol of checker.getExportsOfModule(module)) if (unalias(symbol).declarations?.some((node) => node.getSourceFile().fileName === path)) exported.set(unalias(symbol), { path, name: symbol.name });
  }
  /** Names a file gives to what it imports, for what the exports above can't tell. */
  const imported = new Map();

  const kindOf = ({ path, name }) => {
    const rule = owners.protectedBy(path);
    if (rule.open.has(name) || (rule.open.has("*") && name !== "*")) return "open";
    if (rule.checks.has(name)) return "check";
    if (rule.rules.has(name)) return "rule";
    return "use";
  };
  const symbolAt = (node) => (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node));
  /** What a name picks out of a pattern like `const { x: y } = z`. */
  const picked = (element) => {
    const key = element.propertyName ?? element.name;
    return ts.isIdentifier(key) || ts.isStringLiteralLike(key) ? checker.getTypeAtLocation(element.parent).getProperty(key.text) : undefined;
  };
  const protectedThing = (symbol) => symbol && (imported.get(symbol) ?? exported.get(symbol) ?? exported.get(unalias(symbol)));
  const isBuiltIn = (symbol) => symbol?.declarations?.length > 0 && symbol.declarations.every((node) => libs.has(node.getSourceFile()));

  // --- Text ----------------------------------------------------------------

  /** The code of a node without its comments and line breaks. A function inside it is only "fn", so its own changes don't count here. */
  const textOf = (root) => {
    const out = [];
    const add = (node) => {
      if (node !== root && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))) return out.push("fn");
      const parts = node.getChildren();
      if (parts.length === 0) {
        const text = node.getText();
        if (text) out.push(text);
      } else parts.forEach(add);
    };
    add(root);
    return out.join(" ").replace(/ ,(?= [)\]}])/g, "");
  };
  const isWrapper = (node) => ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node);
  const bare = (node) => (isWrapper(node) || ts.isAwaitExpression(node) ? bare(node.expression) : node);
  const initializerOf = (node) => {
    const declaration = unalias(symbolAt(node))?.valueDeclaration;
    const isConst = declaration && ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) && ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const;
    return isConst ? declaration.initializer : undefined;
  };

  // --- What's written down -------------------------------------------------

  const add = (node, use) => {
    const file = node.getSourceFile();
    // Every change to a protected file already needs a yes. Its checks still count, so the PR says when one goes.
    if (owners.protectedBy(file.fileName)) return;
    uses.push({ path: file.fileName, line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1, ...use });
  };
  /** The call that a name is the start of, or the name by itself. */
  const callAround = (node) => {
    let at = node;
    while ((ts.isPropertyAccessExpression(at.parent) || ts.isElementAccessExpression(at.parent)) && at.parent.expression !== at) at = at.parent;
    return (ts.isCallExpression(at.parent) || ts.isNewExpression(at.parent)) && at.parent.expression === at ? at.parent : at;
  };
  const STORY = /\.stories\.tsx$/;
  const addProtected = (node, thing) => {
    const kind = kindOf(thing);
    // A story shows a protected page's component with made-up data. That needs no yes.
    if (STORY.test(node.getSourceFile().fileName) && /^app\/.*\.tsx$/.test(thing.path)) return;
    if (kind === "use") add(node, { kind: "use", what: thing.name, from: thing.path, text: textOf(callAround(node)) });
    if (kind === "check" || kind === "rule") addCheck(node, thing.name);
  };
  const around = (node, how, text = textOf(node), what = "") => add(node, { kind: "around", how, what, text });

  // --- Checks --------------------------------------------------------------

  const exitOf = (statement) => {
    const last = ts.isBlock(statement) ? statement.statements.at(-1) : statement;
    if (!last) return null;
    if (ts.isThrowStatement(last)) return "throw";
    if (ts.isReturnStatement(last)) {
      const answer = last.expression && bare(last.expression);
      if (!answer) return "return";
      if (!ts.isCallExpression(answer)) return `return ${textOf(answer)}`;
      const status = answer.arguments.find((argument) => ts.isNumericLiteral(argument));
      return `return ${textOf(answer.expression)}${status ? ` ${status.text}` : ""}`;
    }
    const call = ts.isExpressionStatement(last) ? bare(last.expression) : null;
    return call && ts.isCallExpression(call) && EXITS.has(call.expression.getText()) ? call.expression.getText() : null;
  };
  const LOGIC = new Set([S.AmpersandAmpersandToken, S.BarBarToken, S.QuestionQuestionToken]);
  const ORS = (node) => (ts.isParenthesizedExpression(node) ? ORS(node.expression) : ts.isBinaryExpression(node) && node.operatorToken.kind === S.BarBarToken ? [...ORS(node.left), ...ORS(node.right)] : [node]);
  /** What the answer of a check is used for: the condition it's in, and what happens then. */
  const purposeOf = (node) => {
    let top = node;
    let left = null;
    for (;;) {
      const up = top.parent;
      if (ts.isBinaryExpression(up) && !ts.isAssignmentOperator(up.operatorToken.kind) && up.operatorToken.kind !== S.CommaToken) {
        if (LOGIC.has(up.operatorToken.kind) && up.left === top) left ??= { text: `${textOf(top)} ${up.operatorToken.getText()}` };
      } else if (ts.isArrowFunction(up) && up.body === top && ts.isCallExpression(up.parent) && ts.isPropertyAccessExpression(up.parent.expression)) {
        top = up;
        continue;
      } else if (!(isWrapper(up) || ts.isAwaitExpression(up) || ts.isPrefixUnaryExpression(up) || ts.isPropertyAccessExpression(up) || (ts.isCallExpression(up) && (up.expression === top || ts.isArrowFunction(top))))) break;
      top = up;
    }
    const up = top.parent;
    if (ts.isIfStatement(up) && up.expression === top) {
      const exit = exitOf(up.thenStatement);
      const part = exit ? ORS(top).find((each) => each.pos <= node.pos && each.end >= node.end) : top;
      return { asks: true, text: `if ( ${textOf(part ?? top)} ) ${exit ?? "..."}` };
    }
    if (ts.isConditionalExpression(up) && up.condition === top) return { asks: true, text: `${textOf(top)} ? :` };
    if (left) return { asks: true, text: left.text };
    if (ts.isPrefixUnaryExpression(top) || ts.isBinaryExpression(top)) return { asks: true, text: textOf(top) };
    const place = ts.isVariableDeclaration(up) || ts.isExpressionStatement(up) ? "" : ts.isReturnStatement(up) || ts.isArrowFunction(up) ? "return " : "... ";
    return { asks: false, text: `${place}${textOf(top)}` };
  };
  const functionAround = (node) => ts.findAncestor(node.parent, (each) => ts.isFunctionLike(each) || ts.isSourceFile(each));
  /** What a function already waited for, or left with, by the time it gets to a check. */
  const before = (node) => {
    const found = [];
    const end = functionAround(node);
    for (let at = node; at !== end && at.parent; at = at.parent) {
      if (!ts.isBlock(at.parent) && !ts.isSourceFile(at.parent)) continue;
      if (ts.isSourceFile(at.parent)) break;
      for (const statement of at.parent.statements) {
        if (statement === at) break;
        if (ts.isReturnStatement(statement)) found.push({ node: statement, text: "return" });
        const look = (each) => {
          if (ts.isFunctionLike(each)) return;
          if (ts.isAwaitExpression(each) && !FINE_BEFORE.test(textOf(each))) found.push({ node: each, text: textOf(each) });
          else ts.forEachChild(each, look);
        };
        look(statement);
      }
    }
    return found;
  };
  const addCheck = (node, name) => {
    const file = node.getSourceFile();
    const call = callAround(node);
    const line = (at) => file.getLineAndCharacterOfPosition(at.getStart()).line + 1;
    const purpose = purposeOf(call);
    checks.push({ path: file.fileName, line: line(call), name, text: purpose.text, shown: textOf(call), before: before(call).map((each) => ({ ...each, line: line(each.node) })) });
    // `const session = await loadSession()` is only a check together with the `if` after it.
    // One that runs a function gives back what the function made, which says nothing about who's asking.
    if (name === "roles" || (ts.isCallExpression(call) && call.arguments.some((each) => ts.isArrowFunction(each) || ts.isFunctionExpression(each)))) return;
    const declaration = ts.findAncestor(call, (each) => ts.isVariableDeclaration(each) || ts.isFunctionLike(each) || ts.isStatement(each));
    if (!declaration || !ts.isVariableDeclaration(declaration)) return;
    const names = ts.isIdentifier(declaration.name) ? [declaration.name] : declaration.name.elements.filter((each) => ts.isBindingElement(each) && ts.isIdentifier(each.name)).map((each) => each.name);
    const symbols = new Set(names.map((each) => checker.getSymbolAtLocation(each)));
    const look = (each) => {
      if (ts.isIdentifier(each) && !names.includes(each) && symbols.has(symbolAt(each))) {
        const { asks, text } = purposeOf(each);
        if (asks) checks.push({ path: file.fileName, line: line(each), name, text, shown: text, isAfter: true, before: [] });
      }
      ts.forEachChild(each, look);
    };
    look(functionAround(declaration));
  };

  // --- Tables --------------------------------------------------------------

  const addTable = (node, table, access, call, field = "") => {
    const rule = owners.tables.get(table);
    if (!rule) return;
    if (field ? rule.fields.includes(field) : rule.access === "private" || access === "change") add(node, { kind: "table", what: field ? `${table}.${field}` : table, access, text: textOf(call) });
  };
  /** The object literals an argument can be, also through a name or a small function. */
  const objects = (node, depth = 0) => {
    if (!node || depth > 6) return [];
    const next = (each) => objects(each, depth + 1);
    if (isWrapper(node)) return next(node.expression);
    if (ts.isObjectLiteralExpression(node)) return [node];
    if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(next);
    if (ts.isSpreadElement(node)) return next(node.expression);
    if (ts.isConditionalExpression(node)) return [...next(node.whenTrue), ...next(node.whenFalse)];
    if (ts.isBinaryExpression(node)) return [...next(node.left), ...next(node.right)];
    if (ts.isArrowFunction(node) || ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node)) {
      if (!node.body) return [];
      if (!ts.isBlock(node.body)) return next(node.body);
      return node.body.statements.flatMap((each) => (ts.isReturnStatement(each) ? next(each.expression) : []));
    }
    if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) return next(initializerOf(node));
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee) && ["map", "flatMap"].includes(callee.name.text)) return next(node.arguments[0]);
      const symbol = ts.isIdentifier(callee) ? unalias(symbolAt(callee)) : undefined;
      const declaration = symbol?.valueDeclaration;
      return next(declaration && ts.isFunctionDeclaration(declaration) ? declaration : ts.isIdentifier(callee) ? initializerOf(callee) : undefined);
    }
    return [];
  };
  const propertiesOf = (object, depth = 0) =>
    object.properties.flatMap((property) => {
      if (ts.isSpreadAssignment(property)) {
        const inside = depth > 6 ? [] : objects(property.expression);
        return inside.length > 0 ? inside.flatMap((each) => propertiesOf(each, depth + 1)) : [{ name: null, value: undefined, node: property }];
      }
      const name = property.name && (ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name)) ? property.name.text : null;
      if (!name) return [];
      const value = ts.isPropertyAssignment(property) ? property.initializer : ts.isShorthandPropertyAssignment(property) ? property.name : undefined;
      return [{ name, value, node: property }];
    });
  /** Follows a query into the tables it reaches through other tables. */
  const follow = (table, value, call, { writes = false, part = "" } = {}) => {
    const links = tables.get(table);
    for (const object of objects(value)) {
      for (const { name, value: inner, node } of propertiesOf(object)) {
        if (name === null) {
          if (part === "select" || part === "include") around(node, "hidden");
          continue;
        }
        const to = links.get(name);
        if (to) {
          const inside = objects(inner).flatMap((each) => propertiesOf(each));
          const changes = writes && inside.some((each) => /^(create|update|upsert|delete|connect|disconnect|set)/.test(each.name ?? ""));
          addTable(node, to, changes ? "change" : "read", call);
          if (part === "include" || part === "select") rowsOf(to, inner, call, node);
          follow(to, inner, call, { writes, part });
        } else if (["select", "include", "omit"].includes(name)) follow(table, inner, call, { writes, part: name });
        else if (["data", "create", "update", "upsert", "connectOrCreate", "createMany", "updateMany"].includes(name) && !links.has(name)) follow(table, inner, call, { writes: true });
        else follow(table, inner, call, { writes, part: name === "where" ? "where" : part });
        if (part === "select" && inner?.kind !== S.FalseKeyword) addTable(node, table, "read", call, name);
      }
    }
  };
  /** Without a `select`, Prisma gives every field back. */
  const rowsOf = (table, value, call, node) => {
    const names = objects(value).flatMap((each) => propertiesOf(each)).map(({ name }) => name);
    if (names.includes("select")) return;
    for (const field of owners.tables.get(table)?.fields ?? []) addTable(node, table, "read", call, field);
  };
  const addQuery = (node, table, operation) => {
    const call = callAround(node);
    const writes = WRITES.has(operation);
    addTable(node, table, writes ? "change" : "read", call);
    const input = ts.isCallExpression(call) ? call.arguments[0] : undefined;
    if (/^find|AndReturn$/.test(operation)) rowsOf(table, input, call, node);
    follow(table, input, call, { writes });
  };
  const fromClient = (symbol) => {
    const parent = symbol?.declarations?.find((node) => node.getSourceFile().fileName === clientFile)?.parent;
    return parent && (ts.isInterfaceDeclaration(parent) || ts.isClassDeclaration(parent)) ? { owner: parent.name.text, name: symbol.name } : null;
  };
  const isClient = (type) => type.symbol?.name === "PrismaClient" && type.symbol.declarations?.[0].getSourceFile().fileName === clientFile;

  // --- Ways around ---------------------------------------------------------

  /** True for an address on our own site that's written out, like `/api/events/${id}`. */
  const isOwnAddress = (node, depth = 0) => {
    if (!node || depth > 6) return false;
    const next = (each) => isOwnAddress(each, depth + 1);
    if (isWrapper(node)) return next(node.expression);
    if (ts.isStringLiteralLike(node)) return /^\/[\w-]/.test(node.text);
    if (ts.isTemplateExpression(node)) return /^\/[\w-]+\//.test(node.head.text) || (/^\/[\w-]+$/.test(node.head.text) === false && /^\/[\w-]/.test(node.head.text)) || (node.head.text === "" && next(node.templateSpans[0].expression));
    if (ts.isConditionalExpression(node)) return next(node.whenTrue) && next(node.whenFalse);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === S.PlusToken) return next(node.left);
    if (ts.isNewExpression(node) && node.expression.getText() === "Request") return next(node.arguments?.[0]);
    return ts.isIdentifier(node) && next(initializerOf(node));
  };
  const addFetch = (node) => {
    const call = callAround(node);
    if (!ts.isCallExpression(call)) return around(node, "outside", "fetch");
    if (!isOwnAddress(call.arguments[0])) around(call, "outside", `fetch ( ${call.arguments[0] ? textOf(call.arguments[0]) : ""}`);
  };
  const addModule = (node, specifier, names) => {
    const [root] = specifier.replace(/^node:/, "").split("/");
    if (specifier === "next/script") return around(node, "html", `${specifier} ${names}`);
    if (specifier.startsWith("cloudflare:")) return around(node, "settings", `${specifier} ${names}`, specifier);
    if ((specifier.startsWith("node:") && !HARMLESS_NODE.has(root)) || NODE.has(root)) return around(node, "machine", `${specifier} ${names}`, specifier);
    if (POWERFUL.test(specifier)) around(node, "package", `${specifier} ${names}`, specifier);
  };
  const isGlobalObject = (node) => {
    if (isWrapper(node)) return isGlobalObject(node.expression);
    if (!ts.isIdentifier(node)) return false;
    const value = initializerOf(node);
    if (value) return isGlobalObject(value);
    return GLOBAL_OBJECTS.has(node.text) && !(checker.getSymbolAtLocation(node)?.declarations ?? []).some((each) => code.has(each.getSourceFile().fileName));
  };
  const globalName = (node, name, symbol) => {
    if (name === "fetch") addFetch(node);
    else if (REACHES_OUT.has(name)) around(callAround(node), "outside");
    else if (RUNS_TEXT.has(name)) around(callAround(node), "text");
    else if (RAW_HTML.has(name) || (name === "write" && symbol?.parent?.name === "Document")) {
      const place = ts.isIdentifier(node) && ts.isPropertyAccessExpression(node.parent) ? node.parent : ts.isElementAccessExpression(node.parent) ? node.parent : node;
      const isRead = !ts.isCallExpression(place.parent) && !(ts.isBinaryExpression(place.parent) && ts.isAssignmentOperator(place.parent.operatorToken.kind) && place.parent.left === place);
      if (!isRead || !symbol) around(place, "html", name);
    }
    else return false;
    return true;
  };
  const addProcess = (node) => {
    const env = node.parent;
    if (ts.isTypeOfExpression(env)) return;
    const next = ts.isPropertyAccessExpression(env) && env.expression === node ? env.parent : null;
    if (next && ts.isPropertyAccessExpression(next) && next.expression === env && next.name.text === "NODE_ENV") return;
    around(node, "settings", textOf(next && ts.isPropertyAccessExpression(next) ? next : env), "process");
  };

  // --- One file ------------------------------------------------------------

  const specifiersOf = (clause) => (clause && (ts.isNamedImports(clause) || ts.isNamedExports(clause)) ? clause.elements.filter((each) => !each.isTypeOnly) : []);
  const visitImport = (node) => {
    const typeOnly = ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly : node.isTypeOnly;
    const specifier = node.moduleSpecifier?.text;
    if (specifier === undefined || typeOnly) return;
    const path = resolve(specifier, node.getSourceFile().fileName);
    if (path && TEST.test(path)) around(node, "test", path, path);
    const clause = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : node.exportClause;
    const names = specifiersOf(clause);
    if (!path) {
      const isEmpty = clause && names.length === 0 && !ts.isNamespaceImport(clause) && !(ts.isImportDeclaration(node) && node.importClause.name);
      if (!isEmpty) addModule(node, specifier, names.map((each) => (each.propertyName ?? each.name).text).join(" "));
      return;
    }
    if (!owners.protectedBy(path)) return;
    if (ts.isExportDeclaration(node)) {
      if (!clause || ts.isNamespaceExport(clause)) addProtected(node, { path, name: "*" });
      for (const each of names) addProtected(each, { path, name: (each.propertyName ?? each.name).text });
      return;
    }
    if (node.importClause?.name) imported.set(checker.getSymbolAtLocation(node.importClause.name), { path, name: "default" });
    if (clause && ts.isNamespaceImport(clause)) imported.set(checker.getSymbolAtLocation(clause.name), { path, name: "*" });
    for (const each of names) imported.set(checker.getSymbolAtLocation(each.name), { path, name: (each.propertyName ?? each.name).text });
  };
  /** `await import("x")` whose names TypeScript can follow from here. */
  const isTakenApart = (call) => {
    let at = call;
    while (isWrapper(at.parent) || ts.isAwaitExpression(at.parent)) at = at.parent;
    const up = at.parent;
    if (ts.isVariableDeclaration(up)) return ts.isObjectBindingPattern(up.name) && !up.name.elements.some((each) => each.dotDotDotToken);
    if (!ts.isPropertyAccessExpression(up)) return false;
    if (up.name.text !== "then") return at !== call;
    const handler = ts.isCallExpression(up.parent) ? up.parent.arguments[0] : undefined;
    const input = handler && ts.isArrowFunction(handler) ? handler.parameters[0] : undefined;
    return Boolean(input && ts.isObjectBindingPattern(input.name) && !input.name.elements.some((each) => each.dotDotDotToken));
  };
  const visitLoad = (call, name = call.arguments[0]) => {
    if (!name || !ts.isStringLiteralLike(name)) return around(call, "load");
    const path = resolve(name.text, call.getSourceFile().fileName);
    if (!path) return addModule(call, name.text, "*");
    if (TEST.test(path)) around(call, "test", path, path);
    if (owners.protectedBy(path) && !isTakenApart(call)) addProtected(call, { path, name: "*" });
  };
  const dynamicKey = (node) => {
    const type = checker.getTypeAtLocation(node.expression);
    if (isGlobalObject(node.expression)) return around(node, "hidden");
    if (isClient(type)) around(node, "hidden");
  };
  /** A name, wherever it's written: `x`, `y.x`, `y["x"]` or `const { x } = y`. */
  const visitName = (node, name, symbol, object) => {
    const thing = protectedThing(symbol);
    if (thing) {
      if (thing.name !== "*") return addProtected(node, thing);
      const up = node.parent;
      const isPath = (ts.isPropertyAccessExpression(up) && up.expression === node) || (ts.isElementAccessExpression(up) && up.expression === node && ts.isStringLiteralLike(up.argumentExpression));
      const isPattern = ts.isVariableDeclaration(up) && ts.isObjectBindingPattern(up.name) && !up.name.elements.some((each) => each.dotDotDotToken);
      if (!isPath && !isPattern) addProtected(node, thing);
      return;
    }
    // withAuth() and withPermission() hand these over too, and the config has secrets in it.
    if (["config", "kv"].includes(name) && symbol?.declarations?.some((each) => owners.protectedBy(each.getSourceFile().fileName))) return around(node, "settings", name, name);
    const client = fromClient(symbol);
    if (client?.owner.startsWith("Table_")) return addQuery(node, client.owner.slice("Table_".length), client.name);
    if (RAW.has(name)) return around(callAround(node), "sql");
    if (client && tableOf.has(name)) {
      const up = ts.isIdentifier(node) && ts.isPropertyAccessExpression(node.parent) ? node.parent : node;
      if (!ts.isPropertyAccessExpression(up.parent) && !ts.isElementAccessExpression(up.parent)) addTable(node, tableOf.get(name), "change", up);
      return;
    }
    if (object) {
      // The type got lost on the way, so the names have to do.
      const table = ts.isPropertyAccessExpression(object) ? object.name.text : ts.isElementAccessExpression(object) && ts.isStringLiteralLike(object.argumentExpression) ? object.argumentExpression.text : null;
      if (table && tableOf.has(table) && (WRITES.has(name) || READS.has(name)) && !symbol) return addQuery(node, tableOf.get(table), name);
      if (name === "process" && isGlobalObject(object)) return addProcess(node.parent);
      if (["api", "handler", "$context"].includes(name) && /auth$/i.test(object.getText())) return around(callAround(node), "sign-in");
      if (name === "constructor" && ts.isCallExpression(callAround(node))) return around(callAround(node), "text");
      if (name === "roles" && ts.isPropertyAccessExpression(node.parent.parent) && ["includes", "some", "every"].includes(node.parent.parent.name.text)) return addCheck(node.parent.parent.name, "roles");
    }
    if (name === "process" && !object && !symbol) return addProcess(node);
    // Handed to something else as a whole, like Reflect.get(globalThis, name).
    if (["globalThis", "window", "self", "global"].includes(name) && !object && isGlobalObject(node) && ts.isCallExpression(node.parent) && !/\bspyOn$/.test(node.parent.expression.getText())) return around(node.parent, "hidden");
    if (name === "require" && !object && !symbol) return ts.isCallExpression(node.parent) && node.parent.expression === node ? visitLoad(node.parent) : around(node, "load");
    if (isBuiltIn(symbol) || (!symbol && (object ? name === "fetch" || RAW_HTML.has(name) || isGlobalObject(object) : true))) globalName(node, name, symbol);
  };
  const ADDRESSES = owners.addresses.map((address) => address.replace(/\/$/, ""));
  const visitText = (node, text) => {
    // A story names the addresses it makes up answers for.
    if (STORY.test(node.getSourceFile().fileName) && !ts.findAncestor(node, (each) => ts.isCallExpression(each) && each.expression.getText() === "fetch")) return;
    const address = ADDRESSES.find((each) => text.includes(each) && !/[\w-]/.test(text[text.indexOf(each) + each.length] ?? ""));
    if (address) add(node, { kind: "address", what: address, text });
  };

  const visit = (node) => {
    if (ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) return visitImport(node);
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node))) return;
    if (ts.isExternalModuleReference(node)) return visitLoad(node, node.expression);
    if (ts.isIdentifier(node)) {
      const up = node.parent;
      if (ts.isPropertyAccessExpression(up) && up.name === node) visitName(node, node.text, checker.getSymbolAtLocation(node), up.expression);
      else if (ts.isBindingElement(up) && (up.propertyName ?? up.name) === node && ts.isObjectBindingPattern(up.parent)) visitName(node, node.text, picked(up), null);
      else if (ts.isBindingElement(up) && up.name === node) return;
      else if ((ts.isPropertyAssignment(up) || ts.isJsxAttribute(up)) && up.name === node) {
        if (RAW_HTML.has(node.text)) around(up, "html");
      } else if (ts.isDeclarationStatement(up) || ts.isMethodDeclaration(up) || ts.isPropertyDeclaration(up) || ts.isParameter(up) || ts.isVariableDeclaration(up) || ts.isFunctionExpression(up) || ts.isClassExpression(up)) {
        if (up.name !== node) visitName(node, node.text, symbolAt(node), null);
      } else if (!ts.isLabeledStatement(up) && !ts.isBreakOrContinueStatement(up) && !ts.isMetaProperty(up)) visitName(node, node.text, symbolAt(node), null);
      return;
    }
    if (ts.isElementAccessExpression(node)) {
      const key = node.argumentExpression;
      if (ts.isStringLiteralLike(key)) visitName(key, key.text, checker.getSymbolAtLocation(key), node.expression);
      else if (!ts.isNumericLiteral(key)) dynamicKey(node);
    }
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === S.ImportKeyword) visitLoad(node);
      const callee = node.expression.getText();
      if (callee.startsWith("import.meta.glob")) around(node, "load");
      if (/(^|\.)(setTimeout|setInterval)$/.test(callee) && node.arguments[0] && (ts.isStringLiteralLike(node.arguments[0]) || ts.isTemplateExpression(node.arguments[0]) || ts.isBinaryExpression(node.arguments[0]))) around(node, "text");
    }
    if (ts.isAsExpression(node) && isClient(checker.getTypeAtLocation(node.expression)) && !isClient(checker.getTypeAtLocation(node))) around(node, "hidden");
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ["script", "iframe", "object", "embed"].includes(node.tagName.getText())) around(node, "html");
    if (ts.isStringLiteralLike(node)) visitText(node, node.text);
    if (ts.isTemplateExpression(node)) for (const part of [node.head, ...node.templateSpans.map(({ literal }) => literal)]) visitText(part, part.text);
    ts.forEachChild(node, visit);
  };

  const files = [...code.keys()].filter((path) => !TEST.test(path)).map((path) => program.getSourceFile(path));
  for (const file of files) ts.forEachChild(file, visit);

  // --- Routes, server actions and pages ------------------------------------

  const direct = new Map();
  /** What the code of a node leads to: other functions of ours, a check, the database. */
  const leadsTo = (root) => {
    if (direct.has(root)) return direct.get(root);
    const found = { check: false, data: false, changes: false, next: new Set() };
    direct.set(root, found);
    const look = (node) => {
      if (ts.isImportDeclaration(node) || (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node))) return;
      if (ts.isIdentifier(node)) {
        const symbol = unalias(symbolAt(node));
        const thing = protectedThing(symbolAt(node));
        if (thing && thing.name !== "*") {
          if (kindOf(thing) === "check") found.check = true;
          if (thing.path === "lib/db.ts") found.data = true;
        }
        const query = fromClient(symbol);
        if (query?.owner.startsWith("Table_")) found.data = true;
        if (query && (WRITES.has(query.name) || query.name.startsWith("$execute"))) found.changes = true;
        const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
        if (declaration && declaration !== root && code.has(declaration.getSourceFile().fileName) && (ts.isFunctionDeclaration(declaration) || (ts.isVariableDeclaration(declaration) && ts.isSourceFile(declaration.parent.parent.parent)))) found.next.add(declaration);
      }
      ts.forEachChild(node, look);
    };
    look(root);
    return found;
  };
  const reach = (root) => {
    const seen = new Set([root]);
    const result = { check: false, data: false, changes: false };
    for (const node of seen) {
      const { check, data, changes, next } = leadsTo(node);
      result.check ||= check;
      result.data ||= data;
      result.changes ||= changes;
      for (const each of next) seen.add(each);
    }
    return result;
  };
  const hasServerLine = (statements) => {
    for (const statement of statements) {
      if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) return false;
      if (statement.expression.text === "use server") return true;
    }
    return false;
  };
  const addEntry = (path, name, node, what, onlyWithData = false) => {
    const { check, data } = node ? reach(node) : { check: false, data: true };
    const file = program.getSourceFile(path);
    entries.push({ path, name, what, line: node && node.getSourceFile() === file ? file.getLineAndCharacterOfPosition(node.getStart()).line + 1 : 1, isOpen: !check && (data || !onlyWithData) });
  };
  for (const path of code.keys()) {
    if (TEST.test(path)) continue;
    const file = program.getSourceFile(path);
    const module = checker.getSymbolAtLocation(file);
    const exportsOf = () => (module ? checker.getExportsOfModule(module) : []).map((symbol) => ({ name: symbol.name, node: unalias(symbol).valueDeclaration ?? unalias(symbol).declarations?.find((each) => code.has(each.getSourceFile().fileName)) }));
    const [, kind] = /^app\/(?:.*\/)?(route|page|layout|template|default)\.\w+$/.exec(path) ?? [];
    if (kind === "route") {
      for (const { name, node } of exportsOf()) if (METHODS.has(name)) addEntry(path, name, node, "route");
    } else if (kind) addEntry(path, kind, file, "page", true);
    if (hasServerLine(file.statements)) for (const { name, node } of exportsOf()) addEntry(path, name, node, "action");
    else {
      const look = (node) => {
        if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body) && hasServerLine(node.body.statements)) addEntry(path, node.name?.getText() ?? "an action", node, "action");
        ts.forEachChild(node, look);
      };
      if (code.get(path).includes("use server")) look(file);
    }
  }

  // Reading something before a check is common, and what's read goes nowhere without it. A change stays.
  for (const check of checks) check.before = check.before.filter(({ node, text }) => text === "return" || reach(node).changes);

  return { uses, checks, entries };
}
