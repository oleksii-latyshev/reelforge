import ts from 'typescript';

const LIFETIME_WRAPPERS = ['Atom.keepAlive', 'Atom.setIdleTTL'];

function declaresLifetime(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  const text = node.getText(sourceFile);
  return LIFETIME_WRAPPERS.some((wrapper) => text === wrapper || text.startsWith(`${wrapper}(`));
}

function isWrappedWithLifetime(call: ts.CallExpression, sourceFile: ts.SourceFile): boolean {
  for (let node: ts.Node = call; !ts.isVariableDeclaration(node); node = node.parent) {
    if (ts.isSourceFile(node)) return false;
    if (!ts.isCallExpression(node)) continue;
    if (declaresLifetime(node.expression, sourceFile)) return true;
    const isPipe =
      ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'pipe';
    if (isPipe && node.arguments.some((argument) => declaresLifetime(argument, sourceFile))) {
      return true;
    }
  }
  return false;
}

function isFunctionAtomCall(node: ts.Node, sourceFile: ts.SourceFile): node is ts.CallExpression {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false;
  return (
    node.expression.name.text === 'fn' &&
    node.expression.expression.getText(sourceFile) !== 'Effect'
  );
}

export function findFunctionAtomsWithoutLifetime(source: string, fileName = 'file.ts'): number[] {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const calls: ts.CallExpression[] = [];
  function visit(node: ts.Node): void {
    if (isFunctionAtomCall(node, sourceFile) && !isWrappedWithLifetime(node, sourceFile)) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return calls.map(
    (call) => sourceFile.getLineAndCharacterOfPosition(call.getStart(sourceFile)).line + 1,
  );
}
