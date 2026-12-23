import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { findFunctionAtomsWithoutLifetime } from './check-atom-lifetimes';
import { collectConfigViolations, toolingTypeScriptFiles } from './check-config-conventions';
import { collectPythonViolations } from './check-python-conventions';
import {
  type CommentHit,
  directoriesIn,
  filesUnder,
  lineOf,
  type Violation,
} from './conventions-shared';

export type { CommentHit, Violation };

const TOOL_DIRECTIVE = /^(biome-ignore\b.*:\s*\S|@ts-expect-error\s+\S)/;
const WEB_SRC = join('apps', 'web', 'src');
const WEB_E2E = join('apps', 'web', 'e2e');
const LANDING_SRC = join('apps', 'landing', 'src');
const WEB_SRC_ENTRIES = ['app', 'screens', 'features', 'core', 'shared', 'main.tsx'];
const LANDING_SRC_ENTRIES = ['pages', 'app', 'sections', 'core', 'shared', 'assets'];
const GENERATED_BINDINGS_DIR = join(WEB_SRC, 'core', 'api', 'bindings');
const GLOBAL_STYLESHEETS = [
  join(WEB_SRC, 'app', 'styles.css'),
  join(LANDING_SRC, 'app', 'styles.css'),
];
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const STYLE_BLOCK = /<style\b/g;

function isDirective(commentText: string): boolean {
  const body = commentText.replace(/^\/\/|^\/\*|\*\/$/g, '').trim();
  return TOOL_DIRECTIVE.test(body);
}

function scriptKindOf(fileName: string): ts.ScriptKind {
  return fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function collectNodes(node: ts.Node, sourceFile: ts.SourceFile, into: ts.Node[]): void {
  into.push(node);
  for (const child of node.getChildren(sourceFile)) collectNodes(child, sourceFile, into);
}

function commentRangesAround(text: string, node: ts.Node): ts.CommentRange[] {
  return [
    ...(ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []),
    ...(ts.getTrailingCommentRanges(text, node.getEnd()) ?? []),
  ];
}

function isInside(range: ts.CommentRange, container: ts.Node): boolean {
  return range.pos >= container.getFullStart() && range.end <= container.getEnd();
}

export function findTypeScriptComments(source: string, fileName = 'file.ts'): CommentHit[] {
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKindOf(fileName),
  );
  const nodes: ts.Node[] = [];
  collectNodes(sourceFile, sourceFile, nodes);
  const jsxTexts = nodes.filter((node) => node.kind === ts.SyntaxKind.JsxText);
  const byPosition = new Map<number, ts.CommentRange>();
  for (const node of nodes) {
    if (node.kind === ts.SyntaxKind.JsxText) continue;
    for (const range of commentRangesAround(source, node)) byPosition.set(range.pos, range);
  }
  return [...byPosition.values()]
    .filter((range) => !jsxTexts.some((text) => isInside(range, text)))
    .map((range) => ({ range, text: source.slice(range.pos, range.end) }))
    .filter(({ text }) => !isDirective(text))
    .map(({ range, text }) => ({ line: lineOf(source, range.pos), text }))
    .sort((left, right) => left.line - right.line);
}

export function findAstroViolations(source: string): CommentHit[] {
  const frontmatter = FRONTMATTER.exec(source);
  const frontmatterEnd = frontmatter === null ? 0 : frontmatter[0].length;
  const frontmatterOffset = frontmatter === null ? 0 : lineOf(source, source.indexOf('\n') + 1) - 1;
  const inFrontmatter =
    frontmatter === null
      ? []
      : findTypeScriptComments(frontmatter[1] ?? '').map((hit) => ({
          line: hit.line + frontmatterOffset,
          text: hit.text,
        }));
  const template = source.slice(frontmatterEnd);
  const templateStartLine = lineOf(source, frontmatterEnd) - 1;
  const htmlComments = [...template.matchAll(HTML_COMMENT)].map((match) => ({
    line: templateStartLine + lineOf(template, match.index),
    text: match[0],
  }));
  const styleBlocks = [...template.matchAll(STYLE_BLOCK)].map((match) => ({
    line: templateStartLine + lineOf(template, match.index),
    text: '<style> block: style with Tailwind classes',
  }));
  return [...inFrontmatter, ...htmlComments, ...styleBlocks].sort(
    (left, right) => left.line - right.line,
  );
}

function skipString(source: string, start: number): number {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length && source[index] !== quote) {
    index += source[index] === '\\' ? 2 : 1;
  }
  return index + 1;
}

export function findCssComments(source: string): CommentHit[] {
  const hits: CommentHit[] = [];
  let index = 0;
  while (index < source.length) {
    if (source.startsWith('/*', index)) {
      const closing = source.indexOf('*/', index + 2);
      const end = closing === -1 ? source.length : closing + 2;
      hits.push({ line: lineOf(source, index), text: source.slice(index, end) });
      index = end;
      continue;
    }
    const character = source[index];
    index = character === '"' || character === "'" ? skipString(source, index) : index + 1;
  }
  return hits;
}

export function hasSequenceDiagram(markdown: string): boolean {
  const blocks = [...markdown.matchAll(/```mermaid\n([\s\S]*?)```/g)];
  return blocks.some((block) => /^\s*sequenceDiagram\b/m.test(block[1] ?? ''));
}

export function isGlobalStylesheet(relativePath: string): boolean {
  return GLOBAL_STYLESHEETS.includes(relativePath);
}

function sourceFiles(root: string, base: string, extensions: readonly string[]): string[] {
  return filesUnder(join(root, base), extensions).filter(
    (file) => !relative(root, file).startsWith(GENERATED_BINDINGS_DIR),
  );
}

function strayEntryViolations(root: string, base: string, allowed: readonly string[]): Violation[] {
  if (!existsSync(join(root, base))) return [];
  return readdirSync(join(root, base))
    .filter((name) => !name.startsWith('.') && !allowed.includes(name))
    .map((name) => ({
      location: join(base, name),
      message: `lives outside the layers; only ${allowed.join(', ')} belong in ${base}`,
    }));
}

function commentViolations(
  root: string,
  files: string[],
  find: (file: string) => CommentHit[],
): Violation[] {
  return files.flatMap((file) =>
    find(file).map((hit) => ({
      location: `${relative(root, file)}:${hit.line}`,
      message: `comment is not allowed: ${hit.text.split('\n')[0]}`,
    })),
  );
}

function astroViolations(root: string): Violation[] {
  const files = sourceFiles(root, LANDING_SRC, ['.astro']);
  return files.flatMap((file) =>
    findAstroViolations(readFileSync(file, 'utf8')).map((hit) => ({
      location: `${relative(root, file)}:${hit.line}`,
      message: hit.text.startsWith('<style')
        ? hit.text
        : `comment is not allowed: ${hit.text.split('\n')[0]}`,
    })),
  );
}

function stylesheetViolations(root: string): Violation[] {
  const cssFiles = [
    ...sourceFiles(root, WEB_SRC, ['.css']),
    ...sourceFiles(root, LANDING_SRC, ['.css']),
  ];
  const stray = cssFiles
    .filter((file) => !isGlobalStylesheet(relative(root, file)))
    .map((file) => ({
      location: relative(root, file),
      message: `.css is not allowed; style with Tailwind classes (only ${GLOBAL_STYLESHEETS.join(' and ')} exist)`,
    }));
  const global = commentViolations(
    root,
    cssFiles.filter((file) => isGlobalStylesheet(relative(root, file))),
    (file) => findCssComments(readFileSync(file, 'utf8')),
  );
  return [...stray, ...global];
}

function flowViolations(root: string): Violation[] {
  const featuresDir = join(root, WEB_SRC, 'features');
  return directoriesIn(featuresDir).flatMap((name) => {
    const flowFile = join(featuresDir, name, 'flow.md');
    const location = relative(root, flowFile);
    if (!existsSync(flowFile)) return [{ location, message: 'feature has no flow.md' }];
    if (hasSequenceDiagram(readFileSync(flowFile, 'utf8'))) return [];
    return [{ location, message: 'flow.md has no mermaid sequenceDiagram block' }];
  });
}

function lifetimeViolations(root: string): Violation[] {
  return filesUnder(join(root, WEB_SRC), ['.ts', '.tsx'])
    .filter((file) => !file.includes('.test.'))
    .flatMap((file) =>
      findFunctionAtomsWithoutLifetime(readFileSync(file, 'utf8'), file).map((line) => ({
        location: `${relative(root, file)}:${line}`,
        message:
          'function atom needs a lifetime: Atom.keepAlive so the action finishes after its screen unmounts, or Atom.setIdleTTL when it must stop with its screen',
      })),
    );
}

export function collectViolations(root: string): Violation[] {
  const typeScriptFiles = [
    ...sourceFiles(root, WEB_SRC, ['.ts', '.tsx']),
    ...sourceFiles(root, LANDING_SRC, ['.ts', '.tsx']),
    ...filesUnder(join(root, WEB_E2E), ['.ts']),
    ...toolingTypeScriptFiles(root),
  ];
  return [
    ...strayEntryViolations(root, WEB_SRC, WEB_SRC_ENTRIES),
    ...strayEntryViolations(root, LANDING_SRC, LANDING_SRC_ENTRIES),
    ...commentViolations(root, typeScriptFiles, (file) =>
      findTypeScriptComments(readFileSync(file, 'utf8'), file),
    ),
    ...astroViolations(root),
    ...stylesheetViolations(root),
    ...flowViolations(root),
    ...lifetimeViolations(root),
    ...collectPythonViolations(root),
    ...collectConfigViolations(root),
  ];
}

function main(): void {
  const violations = collectViolations(process.cwd());
  for (const violation of violations) console.error(`${violation.location}: ${violation.message}`);
  if (violations.length > 0) {
    console.error(`${violations.length} convention violation(s)`);
    process.exit(1);
  }
}

if (import.meta.main) main();
