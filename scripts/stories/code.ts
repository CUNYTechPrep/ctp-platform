// The code of an example, the way someone would write it on a page. It's made from
// the story itself, so the two can't differ. Tests, stand-ins and Storybook's own
// parts are left out, and long made-up data becomes a line that says what to pass in.

import { dirname, join } from "node:path/posix";
import ts from "typescript";

type Import = { from: string; imported: string; isType: boolean };
type Named = { text: string; node: ts.Statement };

/** Longer data than this isn't what the example is about. */
const LONG = 14;
/** A part that's written for the example is what it's about. */
const LONG_PART = 60;
const NOTHING = "() => {}";

const parse = (code: string) => ts.createSourceFile("example.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** Takes away the indentation that the first line has where it's written. */
function outdent(node: ts.Node, text: string): string {
  const source = node.getSourceFile();
  const start = source.text.lastIndexOf("\n", node.getStart()) + 1;
  const margin = /^ */.exec(source.text.slice(start))![0].length;
  return text.split("\n").map((line, index) => (index === 0 ? line : line.slice(Math.min(margin, /^ */.exec(line)![0].length)))).join("\n");
}

const bare = (node: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node) || ts.isAsExpression(node) ? bare(node.expression) : node);
const partsOf = (node: ts.Expression | undefined) => (node && ts.isObjectLiteralExpression(bare(node)) ? [...(bare(node) as ts.ObjectLiteralExpression).properties] : []);
const nameOf = (part: ts.ObjectLiteralElementLike) => part.name && (ts.isIdentifier(part.name) || ts.isStringLiteral(part.name)) ? part.name.text : null;
const pick = (parts: ts.ObjectLiteralElementLike[], name: string) => {
  const part = parts.find((each) => nameOf(each) === name);
  return part && ts.isPropertyAssignment(part) ? part.initializer : undefined;
};

/** Every name that a piece of code uses from outside itself, or could. */
function namesIn(code: string): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      const { parent } = node;
      const isKey = (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isPropertyAssignment(parent) && parent.name === node) || ts.isJsxAttribute(parent) || ((ts.isVariableDeclaration(parent) || ts.isFunctionDeclaration(parent) || ts.isParameter(parent)) && parent.name === node);
      if (!isKey) names.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(code));
  return names;
}

export function storyCode(code: string, path: string): Record<string, string> {
  const source = parse(code);
  const imports = new Map<string, Import>();
  const named = new Map<string, Named>();
  const objects = new Map<string, ts.Expression>();

  for (const node of source.statements) {
    if (ts.isImportDeclaration(node) && node.importClause && ts.isStringLiteral(node.moduleSpecifier)) {
      const written = node.moduleSpecifier.text;
      const from = written.startsWith(".") ? `@/${join(dirname(path), written)}` : written;
      const { name, namedBindings, isTypeOnly } = node.importClause;
      if (name) imports.set(name.text, { from, imported: "default", isType: isTypeOnly });
      if (namedBindings && ts.isNamedImports(namedBindings)) for (const each of namedBindings.elements) imports.set(each.name.text, { from, imported: (each.propertyName ?? each.name).text, isType: isTypeOnly || each.isTypeOnly });
    } else if (ts.isVariableStatement(node)) {
      for (const each of node.declarationList.declarations) {
        if (!ts.isIdentifier(each.name) || !each.initializer) continue;
        objects.set(each.name.text, each.initializer);
        named.set(each.name.text, { text: node.getText().replace(/^export /, ""), node });
      }
    } else if ((ts.isFunctionDeclaration(node) || ts.isTypeAliasDeclaration(node)) && node.name) named.set(node.name.text, { text: node.getText(), node });
  }

  const fromTests = (name: string) => /^storybook|^@storybook|^@\/lib\/stories\//.test(imports.get(name)?.from ?? "");
  /** The type of a stand-in that has to give something back, so an empty function won't do. */
  const typeOf = (node: ts.Expression | undefined) => (node && ts.isCallExpression(node) && node.expression.getText() === "fn" ? node.typeArguments?.[0]?.getText() : undefined);
  const givesBack = (node: ts.Expression) => !/^$|=> void$/.test(typeOf(node) ?? "");
  const isStandIn = (node: ts.Expression): boolean => (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "fn" && fromTests("fn")) || (ts.isIdentifier(node) && objects.has(node.text) && !givesBack(objects.get(node.text)!) && isStandIn(objects.get(node.text)!));

  /** The text of some code, with other text in the place of some of its parts. */
  function write(node: ts.Node, swap: (part: ts.Node) => string | null = () => null): string {
    const swaps: { start: number; end: number; text: string }[] = [];
    const visit = (part: ts.Node): void => {
      const text = ts.isShorthandPropertyAssignment(part) && isStandIn(part.name) ? `${part.name.text}: ${NOTHING}` : ts.isExpression(part) && isStandIn(part) ? NOTHING : swap(part);
      if (text === null) return ts.forEachChild(part, visit);
      swaps.push({ start: part.getStart(), end: part.getEnd(), text });
    };
    visit(node);
    let text = "";
    let at = node.getStart();
    for (const each of swaps) {
      text += source.text.slice(at, each.start) + each.text;
      at = each.end;
    }
    return outdent(node, text + source.text.slice(at, node.getEnd()));
  }

  /** Something that only plays back a reply. On a page, the real thing takes its place, so whoever uses it goes without. */
  const playsBack = (name: string): boolean => fromTests(name) || (named.has(name) && isFunction(name) && [...namesIn(named.get(name)!.text)].some((each) => fromTests(each) || (objects.has(each) && typeOf(objects.get(each)) !== undefined)));
  const isFunction = (name: string) => ts.isFunctionDeclaration(named.get(name)!.node) || (objects.has(name) && (ts.isArrowFunction(objects.get(name)!) || ts.isFunctionExpression(objects.get(name)!)));

  type Given = { name: string; node: ts.Expression | null; text: string };
  const given = (parts: ts.ObjectLiteralElementLike[]): Given[] =>
    parts.map((part) => (ts.isPropertyAssignment(part) ? { name: nameOf(part)!, node: bare(part.initializer), text: write(bare(part.initializer)) } : ts.isShorthandPropertyAssignment(part) ? { name: part.name.text, node: part.name, text: isStandIn(part.name) ? NOTHING : part.name.text } : { name: part.getText(), node: null, text: part.getText() })).filter(({ text }) => ![...namesIn(`(${text.startsWith("...") ? `{${text}}` : text})`)].some(playsBack));

  const attribute = ({ name, node, text }: Given) =>
    node === null ? `{${text}}` : ts.isStringLiteral(node) && !/["\\\n]/.test(node.text) ? `${name}="${node.text}"` : text === "true" ? name : /^<[^]*\n/.test(text) ? `${name}={\n  ${text.replaceAll("\n", "\n  ")}\n}` : `${name}={${text}}`;

  function element(tag: string, args: Given[]): string {
    const props = args.filter(({ name, text }) => name !== "children" && text !== "undefined").map(attribute);
    const children = args.find(({ name }) => name === "children");
    const inside = children && (children.node && ts.isStringLiteral(children.node) && !/[{}<>&]/.test(children.node.text) ? children.node.text : children.text.startsWith("<") ? children.text : `{${children.text}}`);
    const indent = (text: string) => text.replaceAll("\n", "\n  ");
    const flat = [tag, ...props].join(" ");
    const open = flat.length < 90 && !flat.includes("\n") ? `<${flat}` : `<${tag}\n  ${props.map(indent).join("\n  ")}\n`;
    const end = open.endsWith("\n") ? "" : inside === undefined ? " " : "";
    if (inside === undefined) return `${open}${end}/>`;
    return open.length + inside.length < 90 && !`${open}${inside}`.includes("\n") ? `${open}>${inside}</${tag}>` : `${open}>\n  ${indent(inside)}\n</${tag}>`;
  }

  /** What's shown for one story, before its imports and data. */
  function body(render: ts.Expression | undefined, tag: string | undefined, args: Given[]): string | null {
    if (!render || !(ts.isArrowFunction(render) || ts.isFunctionExpression(render))) return tag ? element(tag, args) : null;
    const [param] = render.parameters;
    const all = param && ts.isIdentifier(param.name) ? param.name.text : null;
    let whole = param !== undefined && all === null;
    const swap = (part: ts.Node): string | null => {
      if (ts.isJsxAttribute(part) && part.initializer && [...namesIn(`<a ${part.getText()} />`)].some(playsBack)) return "";
      if (!all) return null;
      if (ts.isJsxSpreadAttribute(part) && part.expression.getText() === all) {
        // What's written after the spread wins.
        const own = part.parent.properties.flatMap((each) => (ts.isJsxAttribute(each) ? [each.name.getText()] : []));
        return args.filter(({ name, text }) => !own.includes(name) && text !== "undefined").map(attribute).join(" ");
      }
      if (ts.isPropertyAccessExpression(part) && part.expression.getText() === all) return args.find(({ name }) => name === part.name.text)?.text ?? "undefined";
      if (ts.isIdentifier(part) && part.text === all && part.parent !== param) whole = true;
      return null;
    };
    const inner = bare(render.body as ts.Expression);
    const text = write(ts.isBlock(render.body) ? render.body : inner, swap);
    const list = whole ? `const ${param!.name.getText()} = {\n  ${args.map(({ name, node, text: value }) => (node ? `${name}: ${value},` : `${value},`).replaceAll("\n", "\n  ")).join("\n  ")}\n};\n\n` : "";
    return list + (ts.isBlock(render.body) ? `export function Example() ${text}` : text);
  }

  /** The imports and the data that this code needs, before it. */
  function complete(example: string): string {
    const needs = new Set<string>();
    const data: { at: number; text: string }[] = [];
    const add = (text: string) => {
      for (const name of namesIn(text)) {
        if (needs.has(name)) continue;
        const own = named.get(name);
        if (!own && !imports.has(name)) continue;
        needs.add(name);
        if (!own) continue;
        const { node } = own;
        let line = (typeOf(objects.get(name)) ? node.getText() : write(node)).replace(/^export /, "");
        if (line.split("\n").length > (isFunction(name) ? LONG_PART : LONG) || (!isFunction(name) && line.length > 1_200) || [...namesIn(line)].some(fromTests)) {
          const first = ts.isVariableStatement(node) ? node.declarationList.declarations[0]! : undefined;
          const type = first?.type?.getText() ?? typeOf(first?.initializer) ?? (first?.initializer && (ts.isStringLiteral(first.initializer) || ts.isTemplateLiteral(first.initializer)) ? "string" : undefined);
          line = `${type ? `declare const ${name}: ${type};` : `declare const ${name}: any;`} // Pass in your own`;
        }
        data.push({ at: node.getStart(), text: line });
        add(line);
      }
    };
    add(example);
    const from = new Map<string, string[]>();
    for (const [name, { from: module, imported, isType }] of imports) {
      if (!needs.has(name) || fromTests(name)) continue;
      const written = imported === "default" ? name : `{${imported === name ? name : `${imported} as ${name}`}}`;
      const key = `${isType ? "import type" : "import"}|${module}|${imported === "default"}`;
      from.set(key, [...(from.get(key) ?? []), written.replace(/^\{|\}$/g, "")]);
    }
    const lines = [...from].map(([key, names]) => {
      const [word, module, whole] = key.split("|");
      const list = names.join(", ");
      return `${word} ${whole === "true" ? list : list.length > 90 ? `{\n  ${names.join(",\n  ")},\n}` : `{ ${list} }`} from "${module}";`;
    });
    return [lines.join("\n"), ...data.sort((a, b) => a.at - b.at).map(({ text }) => text), example].filter(Boolean).join("\n\n");
  }

  const meta = partsOf(objects.get("meta"));
  const component = pick(meta, "component")?.getText();
  const found: Record<string, string> = {};
  for (const node of source.statements) {
    if (!ts.isVariableStatement(node) || !node.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const { name, initializer } of node.declarationList.declarations) {
      const story = partsOf(initializer);
      if (pick(story, "tags")?.getText().includes("!design-system")) continue;
      const [theirs, own] = [given(partsOf(pick(meta, "args"))), given(partsOf(pick(story, "args")))];
      const args = [...theirs.map((each) => own.find((other) => other.name === each.name) ?? each), ...own.filter((each) => !theirs.some((other) => other.name === each.name))];
      const example = body(pick(story, "render") ?? pick(meta, "render"), component, args);
      if (example) found[name.getText()] = complete(example);
    }
  }
  return found;
}
