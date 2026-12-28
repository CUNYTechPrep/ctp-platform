// Finds what a version of the code does that matters here: which protected things it uses,
// where it asks who someone is, and which routes don't ask (docs/protected-code.md).
//
// Names are followed with TypeScript, so another name, a file in between, `import * as`
// or `await import()` changes nothing.

import { leftOutOf, ONE_ROW, propertyOf, RAW, READS, WRITES } from "./tables.mjs";

const TEST = /\.test\.\w+$/;
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
/** Node's own modules that can't reach a file, a process or the network. */
const HARMLESS_NODE = new Set(["assert", "buffer", "crypto", "events", "path", "querystring", "string_decoder", "url", "util"]);
const NODE = new Set("async_hooks child_process cluster dgram diagnostics_channel dns fs http http2 https inspector module net os perf_hooks process readline repl stream sys tls tty v8 vm wasi worker_threads zlib".split(" "));
/** Packages that open the database or sign people in. The app has them behind lib/db.ts and lib/auth. */
const POWERFUL = /^(@prisma\/|@neondatabase\/|pg($|[-/])|better-auth($|\/)|prisma($|\/))/;
/** The generated client's own parts. Everyone uses `client`, and `enums` has only names. */
const INSIDE_CLIENT = /(^|\/)generated\/prisma(-node)?\/(?!(client|enums)(\.\w+)?$)/;
const SQL_PARTS = new Set(["sql", "raw", "join"]);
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
 * @param marks What marksOf() gives back.
 * @param known Wrappers of the other version, as `path name`. What calls them is listed here too.
 */
export function scan(ts, { program, checker, code, tables, resolve, clientFile }, owners, marks, known = new Set()) {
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

  /** Names that say it's about a person: every field with a mark of its own, the texts in a private table, and these. */
  const PRIVATE = new Set(["name", "message", "email", "login", "githubLogin"]);
  for (const [name, { access, fields }] of marks) {
    for (const [field, mark] of fields) if (mark.access === "private") PRIVATE.add(field);
    if (access === "private") for (const [field, { type }] of tables.get(name)?.fields ?? []) if (["String", "Json"].includes(type) && !/(^id|Id)$/.test(field)) PRIVATE.add(field);
  }
  for (const word of ["status", "action"]) PRIVATE.delete(word);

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
  const textOf = (root, isWhole = false) => {
    const out = [];
    const add = (node) => {
      if (isWhole && ts.isJsxText(node)) return;
      if (!isWhole && node !== root && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))) return out.push("fn");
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

  // --- Wrappers ------------------------------------------------------------
  //
  // A function that reaches a protected one is as good as that one. So from the things that
  // "spread", it goes on to every function that uses one, and to what uses those.

  /** From a function, class or value at the top of a file to the ones it uses. */
  const leads = new Map();
  /** The ones that use something that spreads, and what. */
  const reaches = new Map();
  const mentions = [];
  const isTop = (node) => ts.isSourceFile(node.parent) || (ts.isVariableDeclaration(node) && ts.isSourceFile(node.parent.parent.parent));
  const topOf = (node) => {
    const top = ts.findAncestor(node, (each) => each.parent && (ts.isFunctionDeclaration(each) || ts.isClassDeclaration(each) || ts.isVariableDeclaration(each) || ts.isExportAssignment(each)) && isTop(each));
    return top ?? null;
  };
  const topOfSymbol = (symbol) => {
    const declaration = unalias(symbol)?.declarations?.find((each) => code.has(each.getSourceFile().fileName) && !ts.isInterfaceDeclaration(each) && !ts.isTypeAliasDeclaration(each));
    // Something inside a function is that function's own business.
    const top = declaration && topOf(declaration);
    if (!top || (top !== declaration && !(ts.isVariableDeclaration(top) && ts.isBindingElement(declaration) && ts.findAncestor(declaration, ts.isVariableDeclaration) === top))) return null;
    return top;
  };
  const spreadFrom = (node, source) => {
    const top = topOf(node);
    if (top && !reaches.has(top)) reaches.set(top, source);
  };
  const leadTo = (node, symbol) => {
    const to = topOfSymbol(symbol);
    if (!to) return;
    const from = topOf(node);
    if (from && from !== to) leads.set(from, (leads.get(from) ?? new Set()).add(to));
    if (to.getSourceFile() !== node.getSourceFile()) mentions.push({ node, to, name: unalias(symbol).name });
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
  /** SQL with all of its text, so a change anywhere in it counts: the template after the name, and what's put together under other names. */
  const addSql = (node) => {
    const call = callAround(node);
    const root = ts.isTaggedTemplateExpression(call.parent) && call.parent.tag === call ? call.parent : call;
    const pieces = new Set();
    const look = (each) => {
      const value = ts.isIdentifier(each) && !(ts.isPropertyAccessExpression(each.parent) && each.parent.name === each) ? pieceOf(each) : undefined;
      if (value && !pieces.has(value)) {
        pieces.add(value);
        look(value);
      }
      ts.forEachChild(each, look);
    };
    if (ts.isCallExpression(root)) root.arguments.slice(0, 1).forEach(look);
    around(root, "sql", [root, ...pieces].map((each) => textOf(each, each !== root)).join(" "));
  };
  /** The text or function of ours that a name stands for. */
  const pieceOf = (node) => {
    const declaration = unalias(symbolAt(node))?.valueDeclaration;
    if (!declaration || !code.has(declaration.getSourceFile().fileName)) return undefined;
    return ts.isVariableDeclaration(declaration) ? declaration.initializer : ts.isFunctionDeclaration(declaration) ? declaration : undefined;
  };
  const STORY = /\.stories\.tsx$/;
  const addProtected = (node, thing, symbol) => {
    const kind = kindOf(thing);
    // A story shows a protected page's component with made-up data. That needs no yes.
    if (STORY.test(node.getSourceFile().fileName) && /^app\/.*\.tsx$/.test(thing.path)) return;
    const { spreads } = owners.protectedBy(thing.path);
    if (kind === "use" && (spreads.has("*") || spreads.has(thing.name))) spreadFrom(node, thing.name === "*" ? thing.path : thing.name);
    else if (kind === "use") leadTo(node, symbol);
    if (kind === "use") add(node, { kind: "use", what: thing.name, from: thing.path, text: textOf(callAround(node)) });
    if (kind === "check" || kind === "rule") addCheck(node, thing.name);
  };
  const SPREADS = new Set(["settings", "sends"]);
  const around = (node, how, text = textOf(node), what = "") => {
    if (SPREADS.has(how)) spreadFrom(node, (how === "sends" ? textOf(node.expression ?? node) : text).replace(/ ?([.?]+) ?/g, "$1"));
    add(node, { kind: "around", how, what, text });
  };

  // --- Logs ----------------------------------------------------------------
  //
  // Only logError() writes to the log. It looks at every value again when it runs, and the types
  // keep a text out. So this looks for what gets into Cloudflare's log another way, a console or the text of
  // an error, and for ways around those types. In a protected file too: its change needs a yes
  // anyway, and this says what to look at.

  const LOG = "lib/observability/log.ts";
  const LOOKED_AT = new Set(["rowId", "routeName", "methodName", "routeTypeName", "slackCode"]);
  const IN_EFFECT = new Set(["useEffect", "useLayoutEffect", "useInsertionEffect", "addEventListener"]);
  const isClientFile = (file) => file.statements.some((each) => ts.isExpressionStatement(each) && ts.isStringLiteral(each.expression) && each.expression.text === "use client");
  const isOnAttribute = (node) => node && ts.isJsxExpression(node) && ts.isJsxAttribute(node.parent) && /^on[A-Z]/.test(node.parent.name.getText());
  /** True for code that only runs in someone's browser: an effect or an event of a client component. The rest of one runs on the server too. */
  const isInBrowser = (node, depth = 0) => {
    const file = node.getSourceFile();
    if (depth > 4 || !isClientFile(file)) return false;
    for (let at = node; at.parent; at = at.parent) {
      if (!ts.isArrowFunction(at) && !ts.isFunctionExpression(at) && !ts.isFunctionDeclaration(at)) continue;
      const up = at.parent;
      if (isOnAttribute(up)) return true;
      if (ts.isCallExpression(up) && up.arguments.includes(at)) {
        const callee = up.expression;
        if (IN_EFFECT.has((ts.isPropertyAccessExpression(callee) ? callee.name : callee).getText())) return true;
        continue;
      }
      // A function with a name: every place that uses it has to be one of those.
      const name = ts.isFunctionDeclaration(at) ? at.name : ts.isVariableDeclaration(up) && ts.isIdentifier(up.name) ? up.name : null;
      const symbol = name && checker.getSymbolAtLocation(name);
      if (!symbol || ts.getCombinedModifierFlags(ts.isFunctionDeclaration(at) ? at : up) & ts.ModifierFlags.Export) continue;
      const used = [];
      const look = (each) => {
        if (ts.isIdentifier(each) && each !== name && each.text === name.text && symbolAt(each) === symbol) used.push(each);
        ts.forEachChild(each, look);
      };
      look(file);
      const isIt = (each) => isOnAttribute(each.parent) || (ts.isCallExpression(each.parent) && each.parent.expression !== each && IN_EFFECT.has(each.parent.expression.getText().split(".").at(-1))) || isInBrowser(each, depth + 1);
      if (used.length > 0 && used.every(isIt)) return true;
    }
    return false;
  };
  const isOnServer = (file) => /^(app|components|lib|worker)\/|^instrumentation\./.test(file.fileName) && !file.fileName.startsWith("lib/observability/") && !STORY.test(file.fileName) && !TEST.test(file.fileName);
  const addLog = (node, how, what, text) => {
    const file = node.getSourceFile();
    if (!isOnServer(file) || (["console", "error"].includes(how) && isInBrowser(node))) return;
    uses.push({ path: file.fileName, line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind: "log", how, what, text });
  };

  const typeOf = (node) => (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node ? checker.getTypeOfSymbolAtLocation(symbolAt(node) ?? checker.getSymbolAtLocation(node), node) : checker.getTypeAtLocation(node));
  const every = (type, holds) => (type.isUnion() ? type.types.every((each) => every(each, holds)) : holds(type));
  const PLAIN = ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Never;
  const isPlain = (node) => every(typeOf(node), (type) => Boolean(type.flags & PLAIN));
  const isFixedType = (node) => every(typeOf(node), (type) => Boolean(type.flags & (PLAIN | ts.TypeFlags.StringLiteral)));
  const isCast = (each) => (ts.isAsExpression(each) && each.type.getText() !== "const") || ts.isTypeAssertionExpression(each);
  /** The names in a piece of code that say it's about a person. */
  const privateNames = (root) => {
    const names = new Set();
    const look = (each) => {
      if (ts.isPropertyAccessExpression(each) && PRIVATE.has(each.name.text)) names.add(each.name.text);
      if (ts.isElementAccessExpression(each) && ts.isStringLiteralLike(each.argumentExpression) && PRIVATE.has(each.argumentExpression.text)) names.add(each.argumentExpression.text);
      if (ts.isIdentifier(each) && !(ts.isPropertyAccessExpression(each.parent) && each.parent.name === each) && !(ts.isPropertyAssignment(each.parent) && each.parent.name === each) && PRIVATE.has(each.text)) names.add(each.text);
      ts.forEachChild(each, look);
    };
    look(root);
    return names;
  };
  /** True when a value only has its type because of a cast, `any` or a type guard, here or where it was made. */
  const isMadeUp = (node, depth = 0) => {
    if (!node || depth > 5 || isPlain(node)) return false;
    const next = (each) => isMadeUp(each, depth + 1);
    if (isCast(node) || typeOf(node).flags & ts.TypeFlags.Any) return true;
    if (isWrapper(node) || ts.isAwaitExpression(node)) return next(node.expression);
    if (ts.isConditionalExpression(node)) return next(node.whenTrue) || next(node.whenFalse);
    if (ts.isBinaryExpression(node)) return next(node.left) || next(node.right);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) return next(node.expression);
    if (ts.isCallExpression(node)) {
      if (LOOKED_AT.has(node.expression.getText())) return false;
      const made = unalias(symbolAt(ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression))?.valueDeclaration;
      const body = made && (ts.isVariableDeclaration(made) ? made.initializer : made.body);
      if (!body || !code.has(made.getSourceFile().fileName)) return false;
      let found = false;
      const look = (each) => {
        found ||= isCast(each);
        ts.forEachChild(each, look);
      };
      look(body);
      return found;
    }
    if (!ts.isIdentifier(node)) return false;
    const symbol = symbolAt(node);
    const made = symbol?.valueDeclaration;
    if (made && ts.isVariableDeclaration(made) && made.initializer) return next(made.initializer) || isGuarded(node, symbol);
    if (made && ts.isBindingElement(made)) return next(ts.findAncestor(made, ts.isVariableDeclaration)?.initializer);
    return isGuarded(node, symbol);
  };
  /** True when a function of ours says what type a value has, and TypeScript believes it. */
  const isGuarded = (node, symbol) => {
    let found = false;
    const look = (each) => {
      if (ts.isCallExpression(each) && each.arguments.some((argument) => ts.isIdentifier(argument) && symbolAt(argument) === symbol)) {
        const signature = checker.getResolvedSignature(each);
        found ||= Boolean(signature && checker.getTypePredicateOfSignature(signature));
      }
      if (!found) ts.forEachChild(each, look);
    };
    look(functionAround(node));
    return found;
  };

  const isFixedText = (node) => (ts.isParenthesizedExpression(node) ? isFixedText(node.expression) : ts.isConditionalExpression(node) ? isFixedText(node.whenTrue) && isFixedText(node.whenFalse) : ts.isStringLiteralLike(node));
  const checkLog = (node) => {
    let at = node;
    while (ts.isPropertyAccessExpression(at.parent) && at.parent.name === at) at = at.parent;
    const call = at.parent;
    // An import, or the name in the file that makes it.
    if (ts.isImportSpecifier(call) || ts.isExportSpecifier(call)) return;
    if (!ts.isCallExpression(call) || call.expression !== at) return addLog(node, "hides", "", textOf(callAround(node)));
    const text = textOf(call);
    const [what, fields] = call.arguments;
    const statement = ts.findAncestor(call, ts.isStatement) ?? call;
    let hides = /@ts-(ignore|expect-error)/.test(statement.getFullText()) || /@ts-nocheck/.test(node.getSourceFile().text) || !what || !isFixedText(what);
    if (fields && !ts.isObjectLiteralExpression(fields)) hides = true;
    else if (fields)
      for (const each of fields.properties) {
        if (ts.isShorthandPropertyAssignment(each)) hides ||= isMadeUp(each.name);
        else if (!ts.isPropertyAssignment(each) || ts.isComputedPropertyName(each.name)) hides = true;
        else hides ||= isMadeUp(each.initializer);
      }
    if (fields) for (const name of privateNames(fields)) addLog(call, "field", name, text);
    if (hides) addLog(call, "hides", "", text);
  };

  /** Cloudflare keeps the whole text of an error that nothing catches. So a text in one has to be written out in the code. */
  const checkErrorText = (node, given) => {
    const names = new Set();
    let isOpen = false;
    const look = (each) => {
      if (ts.isFunctionLike(each) || ts.isStringLiteralLike(each)) return;
      if (ts.isPropertyAssignment(each)) return each.name.getText() === "cause" ? undefined : look(each.initializer);
      if (ts.isShorthandPropertyAssignment(each)) return each.name.text === "cause" ? undefined : look(each.name);
      if (ts.isObjectLiteralExpression(each) || ts.isArrayLiteralExpression(each) || ts.isTemplateExpression(each) || ts.isTemplateSpan(each) || isWrapper(each) || ts.isBinaryExpression(each) || ts.isConditionalExpression(each)) {
        // The question of a condition isn't in the text.
        if (ts.isConditionalExpression(each)) return [each.whenTrue, each.whenFalse].forEach(look);
        return ts.forEachChild(each, look);
      }
      if (!ts.isExpression(each) || isFixedType(each)) return;
      // Another error, or an object that isn't a text.
      if (every(typeOf(each), (type) => Boolean(type.flags & (PLAIN | ts.TypeFlags.Object)) && !(type.flags & ts.TypeFlags.Any)) && !(ts.isTemplateSpan(each.parent) || ts.isBinaryExpression(each.parent))) return;
      isOpen = true;
      for (const name of privateNames(each)) names.add(name);
    };
    given.forEach(look);
    const text = textOf(node);
    for (const name of names) addLog(node, "error", name, text);
    if (isOpen && names.size === 0) addLog(node, "error", "", text);
  };
  const isErrorClass = ({ kind, expression: made }) => {
    const { text } = ts.isPropertyAccessExpression(made) ? made.name : made;
    if (/^[A-Z]\w*(Error|Exception)$/.test(text ?? "")) return true;
    return kind === S.NewExpression && ["stack", "message"].every((name) => checker.getTypeAtLocation(made.parent).getProperty(name));
  };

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

  const isAsked = (mark, access) => mark?.access === "private" || (mark?.access === "read-only" && access === "change");
  const addTable = (node, table, access, call, field = "") => {
    const rule = marks.get(table);
    if (!rule) return;
    const mark = field ? rule.fields.get(field) : rule;
    if (mark?.spreads && access === "change") spreadFrom(call, field ? `${table}.${field}` : table);
    // The table says it all when it's private.
    if (isAsked(mark, access) && !(field && rule.access === "private")) add(node, { kind: "table", what: field ? `${table}.${field}` : table, access, text: textOf(call) });
  };
  /** True for a filter from a protected file that the list lets everyone use, like stillHere. */
  const isListed = (symbol) => {
    const thing = protectedThing(symbol);
    return Boolean(thing && thing.name !== "*" && kindOf(thing) !== "use");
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
    if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) return next(initializerOf(node) ?? partOf(node));
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee) && ["map", "flatMap"].includes(callee.name.text)) return next(node.arguments[0]);
      const symbol = ts.isIdentifier(callee) ? unalias(symbolAt(callee)) : undefined;
      if (isListed(symbol)) return [];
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
      const key = property.name && ts.isComputedPropertyName(property.name) ? property.name.expression : property.name;
      if (key !== property.name && !ts.isStringLiteralLike(key)) return [{ name: null, value: undefined, node: property }];
      const name = key && (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) ? key.text : null;
      if (!name) return [];
      const value = ts.isPropertyAssignment(property) ? property.initializer : ts.isShorthandPropertyAssignment(property) ? property.name : undefined;
      return [{ name, value, node: property }];
    });
  /** Names that only a query has. */
  const QUERIES = new Set([...READS, ...WRITES].filter((name) => /Many|Unique|First|groupBy/.test(name)));
  const READ_PARTS = new Set(["select", "include", "omit", "where", "cursor", "orderBy", "by", "distinct", "having"]);
  /** The parts that decide which rows come back, or in what order. */
  const FILTERS = new Set(["where", "having", "cursor", "orderBy"]);
  const WRITE_PARTS = new Set(["data", "create", "update", "upsert", "connectOrCreate", "createMany", "updateMany"]);
  /** A value that can't be seen from here could name any field. */
  const isUnseen = (node, depth = 0) => {
    if (!node || depth > 6) return true;
    const next = (each) => isUnseen(each, depth + 1);
    if (isWrapper(node)) return next(node.expression);
    if (ts.isArrayLiteralExpression(node)) return node.elements.some((each) => next(ts.isSpreadElement(each) ? each.expression : each));
    if (ts.isObjectLiteralExpression(node) || ts.isLiteralExpression(node) || [S.TrueKeyword, S.FalseKeyword, S.NullKeyword].includes(node.kind) || (ts.isIdentifier(node) && node.text === "undefined")) return false;
    if (ts.isConditionalExpression(node)) return next(node.whenTrue) || next(node.whenFalse);
    if (ts.isBinaryExpression(node)) return next(node.right) || (node.operatorToken.kind !== S.AmpersandAmpersandToken && next(node.left));
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && isListed(symbolAt(node.expression))) return false;
    if (ts.isIdentifier(node) && isListed(symbolAt(node))) return false;
    const value = ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) ? (initializerOf(node) ?? partOf(node)) : undefined;
    return value ? next(value) : objects(node).length === 0;
  };
  /** Every place that has a name, by its text. Only made when a query has its input in a const. */
  let places = null;
  /** The names of whole files, from `import * as all`. */
  const wholes = [];
  const placesOf = (text) => {
    if (!places) {
      places = new Map();
      const look = (node) => {
        // all["NAME"] is a place too.
        if (ts.isIdentifier(node) || (ts.isStringLiteralLike(node) && (ts.isElementAccessExpression(node.parent) || ts.isBindingElement(node.parent)))) places.set(node.text, [...(places.get(node.text) ?? []), node]);
        if (ts.isNamespaceImport(node)) wholes.push(node.name);
        ts.forEachChild(node, look);
      };
      for (const path of code.keys()) look(program.getSourceFile(path));
    }
    return places.get(text) ?? [];
  };
  const isMethod = (symbol) => /^(Table|One)_/.test(fromClient(symbol)?.owner ?? "");
  /** Whether a whole file with this const in it is used other than by a name that's written out. */
  const isInWhole = (symbol) => {
    // That also finds the whole files.
    placesOf(symbol.name);
    return wholes.some((name) => {
      const file = unalias(checker.getSymbolAtLocation(name));
      if (!file || !(file.flags & ts.SymbolFlags.Module) || !checker.getExportsOfModule(file).some((each) => unalias(each) === symbol)) return false;
      return placesOf(name.text).some((node) => {
        const up = node.parent;
        if (node === name || unalias(symbolAt(node)) !== file || ts.findAncestor(node, ts.isTypeNode)) return false;
        return !((ts.isPropertyAccessExpression(up) && up.expression === node) || (ts.isElementAccessExpression(up) && up.expression === node && ts.isStringLiteralLike(up.argumentExpression)));
      });
    });
  };
  /** Whether a value only goes into queries and into other objects that nothing changes, from where it's used here. */
  const staysAsIs = (node, seen) => {
    const up = node.parent;
    if (isWrapper(up) || ts.isSpreadAssignment(up) || ts.isSpreadElement(up) || ts.isObjectLiteralExpression(up) || ts.isArrayLiteralExpression(up)) return staysAsIs(up, seen);
    if ((ts.isPropertyAssignment(up) && up.initializer === node) || (ts.isConditionalExpression(up) && up.condition !== node)) return staysAsIs(up, seen);
    if (ts.isBinaryExpression(up) && [S.AmpersandAmpersandToken, S.BarBarToken, S.QuestionQuestionToken].includes(up.operatorToken.kind)) return staysAsIs(up, seen);
    if ((ts.isPropertyAccessExpression(up) || ts.isElementAccessExpression(up)) && up.expression === node) return staysAsIs(up, seen);
    if (ts.isShorthandPropertyAssignment(up)) return staysAsIs(up, seen);
    if (ts.isVariableDeclaration(up) && up.initializer === node) return ts.isIdentifier(up.name) && Boolean(ts.getCombinedNodeFlags(up) & ts.NodeFlags.Const) && isKept(checker.getSymbolAtLocation(up.name), seen);
    // What a small function gives back is followed to wherever it's called.
    if (ts.isArrowFunction(up) && up.body === node) return staysAsIs(up, seen);
    if (ts.isReturnStatement(up)) {
      const made = ts.findAncestor(up, ts.isFunctionLike);
      return ts.isFunctionDeclaration(made) && made.name ? isKept(checker.getSymbolAtLocation(made.name), seen) : ts.isArrowFunction(made) && staysAsIs(made, seen);
    }
    // Calling a function gives something back. Calling a method, like `push`, can also change what it's on.
    if (ts.isCallExpression(up) && up.expression === node) return partsOf(bare(node)).length === 0 && staysAsIs(up, seen);
    if (ts.isCallExpression(up)) {
      const callee = bare(up.expression);
      return isMethod(ts.isPropertyAccessExpression(callee) ? checker.getSymbolAtLocation(callee.name) : ts.isElementAccessExpression(callee) ? checker.getSymbolAtLocation(callee.argumentExpression) : undefined);
    }
    return false;
  };
  const kept = new Map();
  /** Whether a const still has what it was made with, wherever it's used. */
  const isKept = (symbol, seen = new Set()) => {
    const real = unalias(symbol);
    if (!real || seen.has(real)) return Boolean(real);
    if (kept.has(real)) return kept.get(real);
    seen.add(real);
    // Every name it goes by. An import or export can give it another one.
    const names = new Set([real.name]);
    const isSame = (node) => {
      const up = node.parent;
      if (unalias(symbolAt(node)) !== real) return true;
      if ((ts.isImportSpecifier(up) || ts.isExportSpecifier(up)) && up.propertyName) {
        if (![up.name, up.propertyName].every((each) => ts.isIdentifier(each) && each.text !== "default")) return false;
        names.add(up.name.text).add(up.propertyName.text);
      }
      if (((ts.isVariableDeclaration(up) || ts.isFunctionDeclaration(up)) && up.name === node) || ts.isImportSpecifier(up) || ts.isExportSpecifier(up)) return true;
      if (ts.findAncestor(node, (each) => ts.isTypeNode(each) && !ts.isExpressionWithTypeArguments(each))) return true;
      return staysAsIs(ts.isShorthandPropertyAssignment(up) ? up : node, seen);
    };
    let answer = !isInWhole(real);
    for (const name of names) answer &&= placesOf(name).every(isSame);
    kept.set(real, answer);
    return answer;
  };
  /** What `NAMES.part` stands for, when NAMES is a const that nothing changes. */
  const partOf = (node) => {
    if (!ts.isPropertyAccessExpression(node)) return undefined;
    let root = node;
    while (ts.isPropertyAccessExpression(root)) root = bare(root.expression);
    if (!isConstName(root) || !isKept(symbolAt(root))) return undefined;
    const declaration = checker.getSymbolAtLocation(node.name)?.valueDeclaration;
    return declaration && ts.isPropertyAssignment(declaration) && code.has(declaration.getSourceFile().fileName) ? declaration.initializer : undefined;
  };
  const isConstName = (node) => ts.isIdentifier(node) && initializerOf(node) !== undefined;
  /** A const that something changes, or gets hold of, after it's made. */
  const isChanged = (node) => Boolean(node) && (isWrapper(node) ? isChanged(node.expression) : isConstName(node) && !isListed(symbolAt(node)) && !isKept(symbolAt(node)));
  /** `__proto__: x` gives an object more than what's written in it. */
  const isPrototype = ({ name }) => {
    const key = name && ts.isComputedPropertyName(name) ? bare(name.expression) : name;
    return Boolean(key) && (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) && key.text === "__proto__";
  };
  /** True when all of what a query asks for is written out: right there, or in a const that nothing changes. */
  const isWritten = (node, depth = 0) => {
    if (!node || depth > 6) return false;
    const next = (each) => isWritten(each, depth + 1);
    if (isWrapper(node)) return next(node.expression);
    if (ts.isLiteralExpression(node) || [S.TrueKeyword, S.FalseKeyword, S.NullKeyword].includes(node.kind) || (ts.isIdentifier(node) && node.text === "undefined")) return true;
    if (ts.isObjectLiteralExpression(node)) return node.properties.every((each) => (ts.isSpreadAssignment(each) ? next(each.expression) : !isPrototype(each)));
    if (ts.isConditionalExpression(node)) return next(node.whenTrue) && next(node.whenFalse);
    if (ts.isBinaryExpression(node)) return next(node.right) && (node.operatorToken.kind === S.AmpersandAmpersandToken || next(node.left));
    if (partOf(node)) return next(partOf(node));
    // A small function of ours makes a new one each time. What it does with its own input is looked at in there.
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const made = unalias(symbolAt(node.expression))?.valueDeclaration;
      const body = (made && ts.isFunctionDeclaration(made) ? made : bare(initializerOf(node.expression) ?? node))?.body;
      const given = body && ts.isBlock(body) ? (body.statements.length === 1 && ts.isReturnStatement(body.statements[0]) ? body.statements[0].expression : undefined) : body;
      return isListed(symbolAt(node.expression)) || Boolean(given && next(given));
    }
    return isConstName(node) && isKept(symbolAt(node)) && next(initializerOf(node));
  };
  const hasPrivate = (table) => {
    const { access, fields } = marks.get(table);
    return access !== "private" && [...fields.values()].some((mark) => mark.access === "private");
  };
  /** The tables that have a private field, or lead to one that has. A query on those can ask for it. */
  const leadsToPrivate = new Set([...tables.keys()].filter((table) => marks.has(table) && hasPrivate(table)));
  for (let size = -1; size !== leadsToPrivate.size; ) {
    size = leadsToPrivate.size;
    for (const [table, { fields }] of tables) if ([...fields.values()].some(({ to }) => leadsToPrivate.has(to))) leadsToPrivate.add(table);
  }
  const anyField = (table, access, call, node) => {
    for (const field of marks.get(table)?.fields.keys() ?? []) addTable(node, table, access, call, field);
  };
  /** Follows a query into the fields it names, and into the tables it reaches through other tables. */
  const follow = (table, value, call, { writes = false, part = "" } = {}) => {
    const { fields } = tables.get(table);
    if (part !== "" && !writes && (["select", "include", "omit"].includes(part) ? leadsToPrivate : { has: hasPrivate }).has(table) && isChanged(value)) around(call, "hidden");
    // by: ["email"]
    const named = value && ts.isArrayLiteralExpression(value) ? value.elements : value ? [value] : [];
    if (["by", "distinct"].includes(part) || part.startsWith("_")) for (const each of named) if (ts.isStringLiteralLike(each)) addTable(each, table, "read", call, each.text);
    for (const object of objects(value)) {
      for (const { name, value: inner, node } of propertiesOf(object)) {
        const access = writes && !READ_PARTS.has(part) ? "change" : "read";
        if (name === null) {
          const from = ts.isSpreadAssignment(node) ? node.expression : null;
          if (from && !isUnseen(from)) continue;
          if (access === "change") anyField(table, "change", call, node);
          else if (part === "select" || part === "include" || hasPrivate(table)) around(node, "hidden");
          continue;
        }
        if (name === "__proto__") {
          if (access === "change") anyField(table, "change", call, node);
          else if (leadsToPrivate.has(table)) around(node, "hidden");
          follow(table, inner, call, { writes, part });
          continue;
        }
        const to = fields.get(name)?.to;
        // Deeper in a filter too: `AND: [more]`, `NOT: more`, `user: more` or `user: { is: more }`.
        if (FILTERS.has(part) && (to || !fields.has(name)) && hasPrivate(to ?? table) && isUnseen(inner)) around(node, "hidden");
        if (to) {
          const inside = objects(inner).flatMap((each) => propertiesOf(each));
          const changes = access === "change" && inside.some((each) => /^(create|update|upsert|delete|connect|disconnect|set)/.test(each.name ?? ""));
          addTable(node, to, changes ? "change" : "read", call);
          if (part === "include" || part === "select") {
            if (leadsToPrivate.has(to) && !isWritten(inner)) around(node, "hidden");
            rowsOf(to, inner, call, node);
          }
          follow(to, inner, call, { writes: access === "change", part });
        } else if (fields.has(name)) {
          if (part !== "omit" && (inner?.kind !== S.FalseKeyword || part !== "select")) addTable(node, table, access, call, name);
        } else if (READ_PARTS.has(name)) {
          const isWhole = ["select", "include", "omit"].includes(name);
          if (isWhole ? leadsToPrivate.has(table) && !isWritten(inner) : hasPrivate(table) && isUnseen(inner)) around(node, "hidden");
          follow(table, inner, call, { writes, part: name });
        }
        else if (WRITE_PARTS.has(name)) {
          if (writes && isUnseen(inner)) anyField(table, "change", call, node);
          follow(table, inner, call, { writes });
        } else follow(table, inner, call, { writes, part: name.startsWith("_") ? name : part });
      }
    }
  };
  /** Without a `select`, Prisma gives back every field but the ones the client leaves out (lib/db.ts). Those only when it says so. */
  const rowsOf = (table, value, call, node) => {
    const leftOut = leftOutOf(tables.get(table));
    const asked = new Set();
    // `id ? { select } : { omit }` is two inputs, and each one can ask for something else.
    const inputs = objects(value).map((each) => propertiesOf(each));
    for (const input of inputs.length > 0 ? inputs : [[]]) {
      const isPicked = input.some(({ name }) => name === "select");
      const omitted = input.filter(({ name }) => name === "omit").flatMap(({ value: inner }) => objects(inner)).flatMap((each) => propertiesOf(each));
      for (const field of marks.get(table)?.fields.keys() ?? []) {
        // Only `true` leaves it out. With `undefined` Prisma gives it back. It takes no `select` and `omit` together, so both in one object are two choices as well.
        const named = omitted.filter(({ name }) => name === field);
        if (named.some(({ value: inner }) => inner?.kind !== S.TrueKeyword) || (!isPicked && named.length === 0 && !leftOut.has(field))) asked.add(field);
      }
    }
    for (const field of asked) addTable(node, table, "read", call, field);
  };
  /** Whether the method itself is what's called, and not something on it, like `bind`. */
  const isCalled = (node, call) => {
    if (!ts.isCallExpression(call)) return false;
    const callee = bare(call.expression);
    return callee === node || (ts.isPropertyAccessExpression(callee) && callee.name === node) || (ts.isElementAccessExpression(callee) && callee.argumentExpression === node);
  };
  const addQuery = (node, table, operation) => {
    const call = callAround(node);
    const writes = WRITES.has(operation);
    addTable(node, table, writes ? "change" : "read", call);
    const input = ts.isCallExpression(call) ? call.arguments[0] : undefined;
    // Without an argument it has nothing to hide. Handed to something else, that has the arguments.
    if (leadsToPrivate.has(table) && (WRITES.has(operation) || READS.has(operation)) && (!isCalled(node, call) || (input && !isWritten(input)))) around(call, "hidden");
    if (!["count", "aggregate", "groupBy", "createMany", "updateMany", "deleteMany"].includes(operation)) rowsOf(table, input, call, node);
    follow(table, input, call, { writes });
    // The whole input came from somewhere else, and the fields with it.
    if (writes && !operation.startsWith("delete") && isUnseen(input)) anyField(table, "change", call, node);
  };
  /** A table that's reached from one row, like `.findUnique({ where }).teams({ where })`. It's a query of its own. */
  const addNext = (node, table, field) => {
    const call = callAround(node);
    const { to } = tables.get(table).fields.get(field);
    const input = ts.isCallExpression(call) ? call.arguments[0] : undefined;
    addTable(node, table, "read", call, field);
    addTable(node, to, "read", call);
    if (leadsToPrivate.has(to) && (!isCalled(node, call) || (input && !isWritten(input)))) around(call, "hidden");
    rowsOf(to, input, call, node);
    follow(to, input, call);
  };
  /** The table whose row a query gives back, by the names in it, where the type got lost. With `waited` false, only one that nobody waited for yet. */
  const oneRowOf = (node, depth = 0, waited = true) => {
    const call = bare(node);
    if (depth > 6) return null;
    if (!waited && ts.isAwaitExpression(ts.skipOuterExpressions(node))) return null;
    if (ts.isIdentifier(call)) return initializerOf(call) ? oneRowOf(initializerOf(call), depth + 1, waited) : null;
    if (!ts.isCallExpression(call)) return null;
    const [object, name] = partsOf(bare(call.expression));
    if (!object) return null;
    const [, table] = partsOf(bare(object));
    if (ONE_ROW.has(name) && tableOf.has(table)) return tableOf.get(table);
    const from = oneRowOf(object, depth + 1, waited);
    const next = from && tables.get(from).fields.get(name);
    return next?.to && !next.many ? next.to : null;
  };
  /** The two sides of `x.name` or `x["name"]`. */
  const partsOf = (node) => (ts.isPropertyAccessExpression(node) ? [node.expression, node.name.text] : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? [node.expression, node.argumentExpression.text] : []);
  const isOneRow = (type) => (type.types ?? [type]).some(({ symbol }) => Boolean(symbol?.name.startsWith("One_") && isFromClient(symbol)));
  /** What a value becomes where it goes: `any`, or a type of someone's own with the names of other tables in it. */
  const hidesRow = (type, row) => {
    if (isBlank(type)) return true;
    const names = (row.types ?? [row]).flatMap(({ symbol }) => [...(tables.get(symbol?.name.replace(/^One_/, ""))?.fields ?? [])].filter(([, { to }]) => to).map(([name]) => name));
    return !isOneRow(type) && names.some((name) => type.getProperty(name));
  };
  const isAsync = (fn) => Boolean(ts.getCombinedModifierFlags(fn) & ts.ModifierFlags.Async);
  /** Where a value goes on without its type, like in `const one: any = row` or `row as any`. After that, nothing says what's asked of it. Null when it keeps it, or is a row that's waited for. */
  const losesType = (node, hides, isRow) => {
    let isLost = false;
    // Waiting for an object or a function doesn't wait for a row inside it.
    let isInside = false;
    // What an object, a list or a function around it becomes only matters when nothing can be seen of it anymore.
    let isPart = false;
    let at = node;
    for (;;) {
      const up = at.parent;
      const isCast = ts.isAsExpression(up) || ts.isTypeAssertionExpression(up);
      const type = isCast ? checker.getTypeAtLocation(up) : ts.isExpression(at) ? checker.getContextualType(at) : undefined;
      isLost ||= Boolean(type) && (isPart ? isBlank(type) : hides(type));
      if (isLost && isCast) return up;
      const maker = ts.isReturnStatement(up) ? ts.findAncestor(up, ts.isFunctionLike) : ts.isArrowFunction(up) ? up : null;
      if (maker) {
        // An async function waits for what it gives back.
        if (isRow && isAsync(maker) && !isInside) return null;
        if (isLost || !(ts.isArrowFunction(maker) || ts.isFunctionExpression(maker))) return isLost ? up : null;
        isInside = true;
        isPart = true;
        at = maker;
        continue;
      }
      const isChoice = (ts.isConditionalExpression(up) && up.condition !== at) || (ts.isBinaryExpression(up) && [S.AmpersandAmpersandToken, S.BarBarToken, S.QuestionQuestionToken].includes(up.operatorToken.kind));
      if (isWrapper(up) || isChoice || ts.isArrayLiteralExpression(up) || ts.isObjectLiteralExpression(up) || ts.isPropertyAssignment(up) || ts.isShorthandPropertyAssignment(up)) {
        isInside ||= ts.isObjectLiteralExpression(up);
        isPart ||= ts.isObjectLiteralExpression(up) || ts.isArrayLiteralExpression(up);
        at = up;
        continue;
      }
      if (isRow && ts.isAwaitExpression(up) && !isInside) return null;
      if (isRow && ts.isCallExpression(up)) {
        const callee = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(up.expression) ? up.expression.name : up.expression);
        // `$transaction([row])` and `Promise.all([row])` wait for it too.
        if (isFromClient(callee) || (!isInside && isBuiltIn(callee) && callee.parent?.name === "PromiseConstructor")) return null;
      }
      // `const { db } = read` keeps the type. What's unusual in the pattern itself is up to visitPattern().
      // It only looks at objects, so not when there's a list anywhere in it.
      const isPlain = (ts.isVariableDeclaration(up) || ts.isParameter(up)) && !up.type && ts.isObjectBindingPattern(up.name) && !hasList(up.name);
      return isLost && !isPlain ? up : null;
    }
  };
  const hasList = (pattern) => ts.isArrayBindingPattern(pattern) || pattern.elements.some(({ name }) => !ts.isIdentifier(name) && hasList(name));
  const fromClient = (symbol) => {
    const parent = symbol?.declarations?.find((node) => node.getSourceFile().fileName === clientFile)?.parent;
    return parent && (ts.isInterfaceDeclaration(parent) || ts.isClassDeclaration(parent)) ? { owner: parent.name.text, name: symbol.name } : null;
  };
  const isFromClient = (symbol) => Boolean(symbol?.declarations?.some((node) => node.getSourceFile().fileName === clientFile));
  /** The client, or the one inside a transaction. */
  const isClient = (type) => isFromClient(type.getProperty?.("$queryRaw"));
  const typeOfPart = (symbol) => checker.getTypeOfSymbolAtLocation(symbol, program.getSourceFile(clientFile));
  const isBlank = (type) => Boolean(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.NonPrimitive));
  const hasAnyKey = (type) => checker.getIndexInfosOfType(type).length > 0;
  const holders = new Map();
  /** Whether a type is the client or has it in a part, like what a dashboard's card reads with. */
  const holdsClient = (given, depth = 0) => {
    const type = checker.getNonNullableType(given);
    if (isClient(type)) return true;
    if (depth > 1 || !(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) return false;
    if (holders.has(type)) return holders.get(type);
    holders.set(type, false);
    const parts = type.getProperties().filter((each) => each.declarations?.some((node) => code.has(node.getSourceFile().fileName)));
    const answer = parts.length < 40 && parts.some((each) => holdsClient(typeOfPart(each), depth + 1));
    // A deeper look stops earlier, so only what the first one says is kept.
    if (depth === 0 || answer) holders.set(type, answer);
    else holders.delete(type);
    return answer;
  };
  /** Whether a type of someone's own hides the client that the real type has: `any`, any key at all, or a table with private data and methods that aren't the client's. `isWhole` for a function that gets the client by itself: then leaving it out hides it too. */
  const hidesClient = (given, real, isWhole = false, depth = 0) => {
    const [own, had] = [given, real].map((each) => checker.getNonNullableType(each));
    if (own === had || own.flags & ts.TypeFlags.TypeParameter) return false;
    if (isBlank(own) || hasAnyKey(own)) return true;
    if (isClient(had)) {
      const shared = own.getProperties().filter((each) => had.getProperty(each.name));
      return shared.length === 0 || shared.some((each) => {
        const type = typeOfPart(each);
        if (each.declarations?.every((node) => node.getSourceFile().fileName === clientFile) || isFromClient(type.symbol)) return false;
        if (isBlank(type) || hasAnyKey(type)) return true;
        const table = tableOf.get(each.name);
        const mark = marks.get(table);
        const has = (methods) => type.getProperties().some(({ name }) => methods.has(name));
        // A type that only writes, like the one that saves events, has the names of what it does in it.
        return !table || (has(READS) && (isAsked(mark, "read") || hasPrivate(table))) || (isWhole && has(WRITES) && isAsked(mark, "change"));
      });
    }
    if (depth > 1) return false;
    return had.getProperties().some((each) => {
      const type = typeOfPart(each);
      if (!holdsClient(type, depth + 1)) return false;
      const same = own.getProperty(each.name);
      return same ? hidesClient(typeOfPart(same), type, isWhole, depth + 1) : isWhole;
    });
  };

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
    if (/(^|\/)generated\/protected-fields(\.\w+)?$/.test(specifier)) return around(node, "client", `${specifier} ${names}`);
    if (POWERFUL.test(specifier) || INSIDE_CLIENT.test(specifier)) around(node, "package", `${specifier} ${names}`, specifier);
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
    else if (name === "console" || name === "reportError") addLog(node, "console", "", textOf(callAround(node)));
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
    if (isClient(type) || isOneRow(type) || oneRowOf(node.expression, 0, false)) around(node, "hidden");
  };
  /** A row or the client that goes on without its type can lead anywhere from there. */
  const visitValue = (node) => {
    const type = checker.getTypeAtLocation(node);
    const place = isOneRow(type) ? losesType(node, (next) => hidesRow(next, type), true) : holdsClient(type) ? losesType(node, (next) => hidesClient(next, type), false) : null;
    // `db as any` is on the list already.
    if (place && !(ts.isAsExpression(place) && place.expression === node && isClient(type))) around(place, "hidden");
  };
  const partsOfSignature = (type) => (type.types ?? [type]).flatMap((each) => each.getCallSignatures()).map((each) => each.getParameters());
  /** `withDb((db: any) => ...)`: a function that gets the client, and says that it gets something else. */
  const visitFunction = (node) => {
    const own = partsOfSignature(checker.getTypeAtLocation(node));
    if (own.length === 0) return;
    const context = ts.isMethodDeclaration(node) ? checker.getContextualType(node.parent)?.getProperty(node.name.getText()) : checker.getContextualType(node);
    if (!context) return;
    for (const real of partsOfSignature(checker.getNonNullableType(ts.isMethodDeclaration(node) ? typeOfPart(context) : context))) {
      for (const [index, part] of real.entries()) {
        if (!holdsClient(typeOfPart(part))) continue;
        for (const parts of own) {
          const isRest = (each) => Boolean(each?.valueDeclaration && ts.isParameter(each.valueDeclaration) && each.valueDeclaration.dotDotDotToken);
          const mine = parts[index] ?? (isRest(parts.at(-1)) ? parts.at(-1) : undefined);
          if (mine && hidesClient(typeOfPart(mine), typeOfPart(part), true)) return around(ts.isFunctionLike(node) ? (mine.valueDeclaration ?? node) : node, "hidden");
        }
      }
    }
  };
  /** A type of someone's own with only a table's methods in it. */
  const isTableLike = (type) => {
    const names = type.getProperties().map(({ name }) => name);
    return names.length > 0 && names.every((name) => READS.has(name) || WRITES.has(name));
  };
  const DASHBOARD = /^dashboards\//;
  /** A file for the platform dashboard is found by its folder, so no call says what its `load` and `view` get. They have to say it themselves. */
  const visitDashboard = (node) => {
    const type = checker.getTypeAtLocation(node);
    const inside = (each) => [each, checker.getIndexTypeOfType(each, ts.IndexKind.Number)].filter(Boolean);
    const context = checker.getContextualType(node);
    const isExported = ts.isExportAssignment(node.parent) || (ts.isCallExpression(node.parent) && ts.isExportAssignment(node.parent.parent));
    if (isBlank(type)) {
      if (isExported || (context && inside(checker.getNonNullableType(context)).some((each) => ["load", "view", "cards"].some((name) => each.getProperty(name))))) around(node, "hidden");
      return;
    }
    for (const part of inside(type).flatMap((each) => ["load", "view"].map((name) => each.getProperty(name)).filter(Boolean))) {
      const shown = checker.getNonNullableType(typeOfPart(part));
      const isRead = (each) => !isBlank(each) && !hasAnyKey(each) && each.getProperty("db") && isClient(typeOfPart(each.getProperty("db")));
      const given = partsOfSignature(shown).map(([first]) => first).find((first) => first && !isRead(typeOfPart(first)));
      const isHere = (each) => each?.getSourceFile() === node.getSourceFile();
      if (isBlank(shown) || given) return around([given?.valueDeclaration, part.valueDeclaration].find(isHere) ?? node, "hidden");
    }
  };
  /** `const { "getRouter": ask } = helpers` is the same as without the quotes. */
  const visitQuoted = (pattern) => {
    for (const { propertyName: key } of pattern.elements) {
      const name = key && ts.isComputedPropertyName(key) ? bare(key.expression) : key;
      if (name && ts.isStringLiteralLike(name)) visitName(name, name.text, checker.getTypeAtLocation(pattern).getProperty(name.text), null);
    }
  };
  /** `const { db } = read`, where the client gets out of the pattern without its type: by a key that can't be seen, with everything else that's in it, or with something of any type in its place. */
  const visitPattern = (pattern) => {
    const type = checker.getTypeAtLocation(pattern);
    if (!holdsClient(type)) return;
    for (const element of pattern.elements) {
      const key = element.propertyName ?? element.name;
      const isKeyHidden = ts.isComputedPropertyName(key) && !ts.isStringLiteralLike(bare(key.expression));
      const name = ts.isComputedPropertyName(key) ? bare(key.expression) : key;
      const part = !element.dotDotDotToken && (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) ? checker.getNonNullableType(type).getProperty(name.text) : undefined;
      const isReplaced = Boolean(element.initializer && part) && holdsClient(typeOfPart(part)) && hidesClient(checker.getTypeAtLocation(element), typeOfPart(part));
      if (isKeyHidden || isReplaced || (element.dotDotDotToken && isClient(type))) around(element, "hidden");
    }
  };
  /** `const { teams } = row`, where the row's type got lost, or the name is in quotes or can't be seen. */
  const visitPicked = (element) => {
    const key = element.propertyName && ts.isComputedPropertyName(element.propertyName) ? bare(element.propertyName.expression) : (element.propertyName ?? element.name);
    const from = ts.isVariableDeclaration(element.parent.parent) ? element.parent.parent.initializer : undefined;
    const type = checker.getTypeAtLocation(element.parent);
    if (element.dotDotDotToken || (ts.isIdentifier(key) && key.parent === element && !(type.flags & ts.TypeFlags.Any))) return;
    const table = from && oneRowOf(from, 0, false);
    if (!table && !isOneRow(type)) return;
    if (!ts.isStringLiteralLike(key) && key.parent !== element) around(element, "hidden");
    else if (table && tables.get(table).fields.get(key.text)?.to) addNext(key, table, key.text);
  };
  /** The table that a value is by its name, where the type got lost: `x.user`, or `user` when that's where it came from. */
  const tableNamed = (node, depth = 0) => {
    const at = bare(node);
    const [, name] = partsOf(at);
    if (name || depth > 6 || !ts.isIdentifier(at)) return name;
    const value = initializerOf(at);
    if (value) return tableNamed(value, depth + 1);
    const from = unalias(symbolAt(at))?.valueDeclaration;
    const key = from && ts.isBindingElement(from) && ts.isObjectBindingPattern(from.parent) ? (from.propertyName ?? from.name) : undefined;
    return key && (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) ? key.text : undefined;
  };
  /**
   * The object literal or the class that a value is made from, right where it's used or in a `const`. A type doesn't count,
   * because a table can have the type of someone's class too. Only when nothing here could put another method in it.
   */
  const makerOf = (node) => {
    const at = bare(node);
    if (ts.isObjectLiteralExpression(at)) {
      const isSeen = at.properties.every((each) => !ts.isSpreadAssignment(each) && !ts.isComputedPropertyName(each.name));
      return isSeen && isThisOnlyRead(at) ? at : undefined;
    }
    if (ts.isNewExpression(at)) {
      const symbol = unalias(symbolAt(at.expression));
      const made = symbol?.valueDeclaration;
      // A constructor can give back something else, and so can a class it's built on or a decorator.
      const isOwn = made && ts.isClassDeclaration(made) && !made.heritageClauses && ![made, ...made.members].some((each) => ts.isConstructorDeclaration(each) || each.modifiers?.some(ts.isDecorator));
      return isOwn && isThisOnlyRead(made) && isOnly(symbol, (each) => ts.isNewExpression(each.parent) || ts.isTypeReferenceNode(each.parent)) ? made : undefined;
    }
    const value = ts.isIdentifier(at) ? initializerOf(at) : undefined;
    const from = value && !ts.isIdentifier(bare(value)) ? makerOf(value) : undefined;
    return from && isOnly(unalias(symbolAt(at)), isMethodCall) ? from : undefined;
  };
  /** Whether that's so for a piece of code and everything in it. */
  const holdsAll = (node, isFine) => isFine(node) && !ts.forEachChild(node, (child) => !holdsAll(child, isFine));
  /** `x.something()` */
  const isMethodCall = (node) => ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node && ts.isCallExpression(node.parent.parent) && node.parent.parent.expression === node.parent;
  /** Whether a name is only used like that. Not when it's exported, because another file could do anything with it. */
  const isOnly = (symbol, isFine) => {
    const { name } = symbol.valueDeclaration;
    if (ts.getCombinedModifierFlags(symbol.valueDeclaration) & ts.ModifierFlags.Export) return false;
    return holdsAll(name.getSourceFile(), (node) => !ts.isIdentifier(node) || node === name || node.text !== name.text || unalias(symbolAt(node)) !== symbol || isFine(node));
  };
  /** Whether `this` is only used by name, like `this.items`. Then what's done with a query's name is asked about there. */
  const isThisOnlyRead = (maker) => holdsAll(maker, (node) => node.kind !== S.ThisKeyword || ts.isPropertyAccessExpression(node.parent));
  /** Whether what a method does is written out in the object it's called on. Then it's no query, whatever its name is. */
  const isWrittenOut = (symbol, object) => {
    const maker = symbol?.declarations?.length ? makerOf(object) : undefined;
    return Boolean(maker) && symbol.declarations.every((each) => each.parent === maker && (ts.isMethodDeclaration(each) || (ts.isPropertyAssignment(each) && ts.isFunctionLike(bare(each.initializer)))));
  };
  /** A name, wherever it's written: `x`, `y.x`, `y["x"]` or `const { x } = y`. */
  const visitName = (node, name, symbol, object) => {
    const thing = protectedThing(symbol);
    if (thing?.path === LOG && thing.name === "logError") checkLog(node);
    if (thing) {
      if (thing.name !== "*") return addProtected(node, thing, symbol);
      const up = node.parent;
      const isPath = (ts.isPropertyAccessExpression(up) && up.expression === node) || (ts.isElementAccessExpression(up) && up.expression === node && ts.isStringLiteralLike(up.argumentExpression));
      const isPattern = ts.isVariableDeclaration(up) && ts.isObjectBindingPattern(up.name) && !up.name.elements.some((each) => each.dotDotDotToken);
      if (!isPath && !isPattern) addProtected(node, thing);
      return;
    }
    // withAuth() and withPermission() hand these over too, and the config has secrets in it.
    if (["config", "kv"].includes(name) && symbol?.declarations?.some((each) => owners.protectedBy(each.getSourceFile().fileName))) return around(node, "settings", name, name);
    // A mailer can be handed over too. What it sends, and to whom, is up to whoever has it.
    if (symbol?.declarations?.some((each) => owners.protectedBy(each.getSourceFile().fileName)?.methods.has(name))) return around(callAround(node), "sends");
    leadTo(node, symbol);
    // Another client, or a changed one, could give back what ours leaves out.
    if (name === "$extends" || (symbol && unalias(symbol).name === "PrismaClient" && isFromClient(unalias(symbol)))) return around(callAround(node), "client");
    if (object && name.startsWith("_") && isClient(checker.getTypeAtLocation(object))) return around(callAround(node), "client");
    // A piece of SQL that's put in a query later.
    if (SQL_PARTS.has(name) && isFromClient(symbol)) return addSql(node);
    const client = fromClient(symbol);
    if (client?.owner.startsWith("Table_")) return addQuery(node, client.owner.slice("Table_".length), client.name);
    if (client?.owner.startsWith("One_")) return addNext(node, client.owner.slice("One_".length), client.name);
    if (RAW.has(name)) {
      if (name.startsWith("$execute") || name.endsWith("Unsafe")) spreadFrom(node, name);
      return addSql(node);
    }
    if (client && tableOf.has(name)) {
      const up = ts.isIdentifier(node) && ts.isPropertyAccessExpression(node.parent) ? node.parent : node;
      if (!ts.isPropertyAccessExpression(up.parent) && !ts.isElementAccessExpression(up.parent)) addTable(node, tableOf.get(name), "change", up);
      return;
    }
    if (object) {
      // The type got lost on the way, so the names have to do.
      const table = tableNamed(object);
      if (table && tableOf.has(table) && (WRITES.has(name) || READS.has(name)) && (!symbol || (isTableLike(checker.getTypeAtLocation(object)) && !isWrittenOut(symbol, object)))) return addQuery(node, tableOf.get(table), name);
      // A query, and nothing says on which table.
      if (QUERIES.has(name) && !isWrittenOut(symbol, object)) return around(callAround(node), "hidden");
      const from = symbol ? null : oneRowOf(object);
      if (from && tables.get(from).fields.get(name)?.to) return addNext(node, from, name);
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

  /** Object.assign and the like, Reflect's functions and Proxy, also under another name. */
  const isMaker = (callee) => {
    const symbol = unalias(symbolAt(ts.isPropertyAccessExpression(callee) ? callee.name : callee));
    return isBuiltIn(symbol) && (symbol.name === "Proxy" || ["ObjectConstructor", "Reflect"].includes(symbol.parent?.name));
  };

  const visitExpression = (node) => {
    visitValue(node);
    if (!(ts.isCallExpression(node.parent) && node.parent.expression === node)) visitFunction(node);
    if (DASHBOARD.test(node.getSourceFile().fileName)) visitDashboard(node);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) return visitImport(node);
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node))) return;
    if (ts.isExternalModuleReference(node)) return visitLoad(node, node.expression);
    if (ts.isObjectBindingPattern(node)) {
      visitPattern(node);
      visitQuoted(node);
    }
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) visitPicked(node);
    if (ts.isIdentifier(node)) {
      const up = node.parent;
      if (ts.isExpression(up) || up.initializer === node || ts.isReturnStatement(up) || ts.isShorthandPropertyAssignment(up)) visitExpression(node);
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
    if ((ts.isNewExpression(node) || ts.isCallExpression(node)) && isErrorClass(node)) checkErrorText(node, node.arguments ?? []);
    if (ts.isThrowStatement(node) && node.expression && every(typeOf(node.expression), (type) => Boolean(type.flags & ts.TypeFlags.StringLike))) checkErrorText(node, [node.expression]);
    // Object.assign(db, ...), new Proxy(db, ...) or `db.user = ...` make another client out of ours.
    if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && node.arguments?.length > 0 && isMaker(node.expression) && node.arguments.some((each) => isClient(checker.getTypeAtLocation(ts.isSpreadElement(each) ? each.expression : each)))) around(node, "client");
    if (ts.isElementAccessExpression(node) || ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) visitExpression(node);
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent))) visitFunction(node);
    if (ts.isObjectLiteralExpression(node) && DASHBOARD.test(node.getSourceFile().fileName)) visitDashboard(node);
    if (ts.isSpreadAssignment(node) && isClient(checker.getTypeAtLocation(node.expression))) around(node, "client");
    if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) {
      for (let at = bare(node.left); ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at); at = bare(at.expression)) if (isClient(checker.getTypeAtLocation(at.expression))) around(node, "client");
    }
    if (ts.isAsExpression(node) && isClient(checker.getTypeAtLocation(node.expression)) && !isClient(checker.getTypeAtLocation(node))) around(node, "hidden");
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ["script", "iframe", "object", "embed"].includes(node.tagName.getText())) around(node, "html");
    if (ts.isStringLiteralLike(node)) visitText(node, node.text);
    if (ts.isTemplateExpression(node)) for (const part of [node.head, ...node.templateSpans.map(({ literal }) => literal)]) visitText(part, part.text);
    ts.forEachChild(node, visit);
  };

  const files = [...code.keys()].filter((path) => !TEST.test(path)).map((path) => program.getSourceFile(path));
  for (const file of files) {
    ts.forEachChild(file, visit);
    // `import { env } from "cloudflare:workers"` gives the settings to everything in the file.
    const hasAll = file.statements.some((each) => ts.isImportDeclaration(each) && each.moduleSpecifier.text?.startsWith("cloudflare:") && !each.importClause?.isTypeOnly);
    if (hasAll) for (const each of file.statements) for (const top of ts.isVariableStatement(each) ? each.declarationList.declarations : [each]) spreadFrom(top, "cloudflare:workers");
  }

  const usedBy = new Map();
  for (const [from, all] of leads) for (const to of all) usedBy.set(to, (usedBy.get(to) ?? new Set()).add(from));
  const isStop = (top) => {
    const path = top.getSourceFile().fileName;
    if (!owners.protectedBy(path)) return false;
    const names = ts.isExportAssignment(top) ? ["default"] : ts.isIdentifier(top.name ?? top) ? [top.name.text] : [];
    return names.some((name) => kindOf({ path, name }) !== "use");
  };
  const queue = [...reaches.keys()];
  for (const top of queue) {
    if (isStop(top)) continue;
    for (const from of usedBy.get(top) ?? []) {
      if (reaches.has(from)) continue;
      reaches.set(from, reaches.get(top));
      queue.push(from);
    }
  }
  /** What a function does in its own file: its code, and that of the ones there that it uses. */
  const wholeText = (top) => {
    const seen = new Set([top]);
    for (const each of seen) for (const next of leads.get(each) ?? []) if (next.getSourceFile() === top.getSourceFile()) seen.add(next);
    return [...seen].map((each) => textOf(each, true)).join("\n");
  };
  const isWrapping = (top) => reaches.has(top) && !isStop(top);
  for (const { node, to, name } of mentions) {
    const path = to.getSourceFile().fileName;
    // Those of a protected file are on the list already, by name.
    if (owners.protectedBy(path) || STORY.test(node.getSourceFile().fileName) || !(isWrapping(to) || known.has(`${path} ${name}`))) continue;
    add(node, { kind: "use", what: name, from: path, through: reaches.get(to) ?? "", text: textOf(callAround(node)) });
  }
  const wrappers = [];
  for (const file of files) {
    const path = file.fileName;
    const module = checker.getSymbolAtLocation(file);
    // Nobody calls a page or a route by its name.
    if (!module || owners.protectedBy(path) || STORY.test(path) || /^app\/(.*\/)?(route|page|layout|template|default|error|loading|not-found)\.\w+$/.test(path)) continue;
    for (const symbol of checker.getExportsOfModule(module)) {
      const top = topOfSymbol(symbol);
      if (top?.getSourceFile() === file && isWrapping(top)) wrappers.push({ path, name: symbol.name, line: file.getLineAndCharacterOfPosition(top.getStart()).line + 1, through: reaches.get(top), text: wholeText(top) });
    }
  }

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

  return { uses, checks, entries, wrappers };
}
