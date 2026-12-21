import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { filesUnder, type Violation } from './conventions-shared';

const API_SOURCE_DIR = join('apps', 'api', 'reelforge');
const API_TESTS_DIR = join('apps', 'api', 'tests');
const PERMANENT_TESTS_KEY = 'apps/api/tests/**';
const MAX_MODULE_LINES = 300;
const FINDER_SCRIPT = join(import.meta.dir, 'find-python-comments.py');

type PythonHit = { readonly path: string; readonly line: number; readonly message: string };

export function legacyPythonGlobs(root: string): string[] {
  const config = Bun.TOML.parse(readFileSync(join(root, 'pyproject.toml'), 'utf8')) as {
    tool?: { ruff?: { lint?: { 'per-file-ignores'?: Record<string, unknown> } } };
  };
  const ignores = config.tool?.ruff?.lint?.['per-file-ignores'] ?? {};
  return Object.keys(ignores).filter((key) => key !== PERMANENT_TESTS_KEY);
}

function isLegacy(relativePath: string, legacyGlobs: readonly string[]): boolean {
  const posixPath = relativePath.split('\\').join('/');
  return legacyGlobs.some((glob) => new Bun.Glob(glob).match(posixPath));
}

function runFinder(files: string[]): PythonHit[] {
  if (files.length === 0) return [];
  const result = Bun.spawnSync(['python3', FINDER_SCRIPT, ...files]);
  if (!result.success) throw new Error(`find-python-comments failed: ${result.stderr.toString()}`);
  return JSON.parse(result.stdout.toString()) as PythonHit[];
}

function lineCount(file: string): number {
  return readFileSync(file, 'utf8').split('\n').length - 1;
}

export function collectPythonViolations(root: string): Violation[] {
  const legacyGlobs = legacyPythonGlobs(root);
  const files = [
    ...filesUnder(join(root, API_SOURCE_DIR), ['.py']),
    ...filesUnder(join(root, API_TESTS_DIR), ['.py']),
  ].filter((file) => !isLegacy(relative(root, file), legacyGlobs));
  const textViolations = runFinder(files).map((hit) => ({
    location: `${relative(root, hit.path)}:${hit.line}`,
    message: hit.message,
  }));
  const sizeViolations = files
    .filter((file) => lineCount(file) > MAX_MODULE_LINES)
    .map((file) => ({
      location: relative(root, file),
      message: `module has more than ${MAX_MODULE_LINES} lines; split it by responsibility`,
    }));
  return [...textViolations, ...sizeViolations, ...ignoredSourceViolations(root)];
}

function ignoredSourceViolations(root: string): Violation[] {
  const result = Bun.spawnSync(
    [
      'git',
      'ls-files',
      '--others',
      '--ignored',
      '--exclude-standard',
      API_SOURCE_DIR,
      API_TESTS_DIR,
    ],
    { cwd: root },
  );
  if (!result.success) return [];
  return result.stdout
    .toString()
    .split('\n')
    .filter((path) => path.endsWith('.py'))
    .map((path) => ({
      location: path,
      message:
        'ignored by .gitignore, so Ruff skips it and git never commits it; re-include its folder',
    }));
}
