// Which feature flags protected code goes by. Each has to be on the locked list (lib/experiments/locked-flags.ts), or any
// fellow could turn protected code on or off. By file: code that only uses something protected isn't in it (docs/protected-code.md).

const HOME = /(^|\/)experiments\/flags(\.[cm]?[jt]sx?)?$/;
const ASKS = new Set(["isFlagEnabled", "flagVersion", "flagAppliesTo"]);

/** @returns {{ line: number, key: string | null }[]} Null for a key that isn't written out, which nobody can look up. */
export function flagsIn(ts, path, text) {
  if (!text.includes("experiments/flags") && !text.includes("./flags")) return [];
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = new Set();
  const found = [];
  const at = (node, key) => found.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, key });
  const from = (node) => node && ts.isStringLiteralLike(node) && HOME.test(node.text);
  (function imports(node) {
    if (ts.isImportDeclaration(node) && from(node.moduleSpecifier)) {
      const bound = node.importClause?.namedBindings;
      if (bound && ts.isNamedImports(bound)) for (const one of bound.elements) if (ASKS.has((one.propertyName ?? one.name).text)) names.add(one.name.text);
      // A whole module, handed on or not, can't be followed.
      if (bound && ts.isNamespaceImport(bound)) at(node, null);
    }
    if (ts.isExportDeclaration(node) && from(node.moduleSpecifier)) at(node, null);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && from(node.arguments[0])) at(node, null);
    ts.forEachChild(node, imports);
  })(source);
  (function uses(node) {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node) && names.has(node.text)) {
      const call = ts.isCallExpression(node.parent) && node.parent.expression === node ? node.parent : null;
      const key = call?.arguments[1];
      at(node, key && ts.isStringLiteralLike(key) ? key.text : null);
    }
    ts.forEachChild(node, uses);
  })(source);
  return found;
}

/** What's wrong, in words, for each protected file. */
export function unlockedFlags(ts, files, owners, locked) {
  return [...files].flatMap(([path, text]) => (owners.protectedBy(path) ? flagsIn(ts, path, text).filter(({ key }) => key === null || !locked.includes(key)).map(({ line, key }) => (key === null ? `${path}:${line} asks for a flag without its name written out` : `${path}:${line} uses ${key}, which isn't in lib/experiments/locked-flags.ts`)) : []));
}
