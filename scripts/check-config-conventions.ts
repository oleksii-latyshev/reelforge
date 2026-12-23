import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import {
  type CommentHit,
  directoriesIn,
  filesUnder,
  lineOf,
  type Violation,
} from './conventions-shared';
import { findShellComments, findTomlComments, findYamlComments } from './find-hash-comments';

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const CONFIG_EXTENSIONS = ['.yml', '.yaml', '.toml', '.sh', '.grit', '.json'];
const SCRIPT_COMMENT_KINDS = new Set([
  ts.SyntaxKind.SingleLineCommentTrivia,
  ts.SyntaxKind.MultiLineCommentTrivia,
]);

export function findScannedComments(source: string): CommentHit[] {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard);
  scanner.setText(source);
  const hits: CommentHit[] = [];
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    if (!SCRIPT_COMMENT_KINDS.has(kind)) continue;
    hits.push({ line: lineOf(source, scanner.getTokenStart()), text: scanner.getTokenText() });
  }
  return hits;
}

export function findHtmlComments(source: string): CommentHit[] {
  return [...source.matchAll(HTML_COMMENT)].map((match) => ({
    line: lineOf(source, match.index),
    text: match[0],
  }));
}

const FINDERS: readonly (readonly [RegExp, (source: string) => CommentHit[]])[] = [
  [/\.ya?ml$/, findYamlComments],
  [/\.toml$/, findTomlComments],
  [/\.sh$/, findShellComments],
  [/\.grit$|(^|\/)tsconfig[^/]*\.json$/, findScannedComments],
  [/\.html$/, findHtmlComments],
];

function filesIn(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(directory, entry.name));
}

function appDirectories(root: string): string[] {
  return directoriesIn(join(root, 'apps')).map((name) => join(root, 'apps', name));
}

export function toolingTypeScriptFiles(root: string): string[] {
  const apps = appDirectories(root);
  const nested = [
    join(root, 'scripts'),
    join(root, 'apps', 'web', 'dev'),
    ...apps.map((app) => join(app, 'scripts')),
  ];
  return [
    ...[root, ...apps].flatMap(filesIn).filter((file) => file.endsWith('.ts')),
    ...nested.flatMap((directory) => filesUnder(directory, ['.ts'])),
  ];
}

function configFiles(root: string): string[] {
  const apps = appDirectories(root);
  const nested = [
    ...['.github', join('.claude', 'hooks'), 'biome', 'scripts'].map((path) => join(root, path)),
    ...apps.map((app) => join(app, 'scripts')),
  ];
  return [
    ...[root, ...apps].flatMap(filesIn),
    ...nested.flatMap((directory) => filesUnder(directory, CONFIG_EXTENSIONS)),
  ];
}

export function collectConfigViolations(root: string): Violation[] {
  return configFiles(root).flatMap((file) => {
    const location = relative(root, file);
    const find = FINDERS.find(([pattern]) => pattern.test(location))?.[1];
    if (!find) return [];
    return find(readFileSync(file, 'utf8')).map((hit) => ({
      location: `${location}:${hit.line}`,
      message: `comment is not allowed: ${hit.text.split('\n')[0]}`,
    }));
  });
}
