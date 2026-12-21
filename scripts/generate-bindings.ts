import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { $ } from 'bun';
import openapiTS, { astToString } from 'openapi-typescript';

const ROOT = join(import.meta.dir, '..');
const BINDINGS_FILE = join(ROOT, 'apps', 'web', 'src', 'core', 'api', 'bindings', 'openapi.ts');
const EXPORT_OPENAPI = [
  'import json, tempfile',
  'from pathlib import Path',
  'from reelforge.app import create_app',
  'from reelforge.core import Settings',
  "print(json.dumps(create_app(Settings(jobs=Path(tempfile.mkdtemp()) / 'jobs')).openapi()))",
].join('\n');

async function exportOpenApi(): Promise<string> {
  return $`uv run --frozen --all-packages python -c ${EXPORT_OPENAPI}`.cwd(ROOT).text();
}

async function generateBindings(): Promise<void> {
  const ast = await openapiTS(await exportOpenApi(), {
    rootTypes: true,
    rootTypesNoSchemaPrefix: true,
  });
  mkdirSync(dirname(BINDINGS_FILE), { recursive: true });
  writeFileSync(BINDINGS_FILE, astToString(ast));
}

await generateBindings();
