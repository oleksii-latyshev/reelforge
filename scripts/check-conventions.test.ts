import { expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findFunctionAtomsWithoutLifetime } from './check-atom-lifetimes';
import {
  collectViolations,
  findAstroViolations,
  findCssComments,
  findTypeScriptComments,
  hasSequenceDiagram,
  isGlobalStylesheet,
} from './check-conventions';

function withProject(files: Record<string, string>, run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'conventions-'));
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function locationsOf(root: string): string[] {
  return collectViolations(root)
    .map((violation) => violation.location)
    .sort();
}

it('finds line, block and JSDoc comments in TypeScript', () => {
  const source = ['// one', 'const a = 1; /* two */', '/** three */', 'export { a };'].join('\n');
  expect(findTypeScriptComments(source).map((hit) => hit.line)).toEqual([1, 2, 3]);
});

it('ignores comment markers inside TypeScript strings, templates and URLs', () => {
  const source = [
    "const url = 'https://example.com/a';",
    'const text = "// not a comment";',
    'const tpl = `/* nope */ http://x`;',
    'const pattern = /\\/\\/x/;',
  ].join('\n');
  expect(findTypeScriptComments(source)).toEqual([]);
});

it('ignores slashes in JSX text but finds JSX expression comments', () => {
  const source = 'export const a = <p>see // here {/* real */}</p>;';
  const hits = findTypeScriptComments(source, 'view.tsx');
  expect(hits.map((hit) => hit.text)).toEqual(['/* real */']);
});

it('allows biome-ignore directives with a reason and flags those without', () => {
  expect(
    findTypeScriptComments('// biome-ignore lint/suspicious/noExplicitAny: boundary\nconst a = 1;'),
  ).toEqual([]);
  expect(
    findTypeScriptComments('// biome-ignore lint/suspicious/noExplicitAny\nconst a = 1;'),
  ).toHaveLength(1);
});

it('allows @ts-expect-error only when it states a reason', () => {
  expect(findTypeScriptComments('// @ts-expect-error the schema lacks a field\nf();')).toEqual([]);
  expect(findTypeScriptComments('// @ts-expect-error\nf();')).toHaveLength(1);
});

it('finds CSS comments but not comment markers inside strings', () => {
  expect(findCssComments('a { content: "/* x */"; }\n/* real */').map((hit) => hit.line)).toEqual([
    2,
  ]);
});

it('finds frontmatter comments, HTML comments and style blocks in Astro files', () => {
  const source = [
    '---',
    '// note',
    "import Layout from '@/app/layout.astro';",
    '---',
    '<Layout>',
    '  <!-- note -->',
    '  <style>a { color: red; }</style>',
    '</Layout>',
  ].join('\n');
  expect(findAstroViolations(source).map((hit) => hit.line)).toEqual([2, 6, 7]);
});

it('accepts an Astro file with no comments and no style block', () => {
  expect(findAstroViolations('---\nconst a = 1;\n---\n<p>{a}</p>')).toEqual([]);
});

it('recognises a mermaid sequenceDiagram', () => {
  expect(hasSequenceDiagram('```mermaid\nsequenceDiagram\n  A->>B: hi\n```')).toBe(true);
  expect(hasSequenceDiagram('```mermaid\nflowchart LR\n  A-->B\n```')).toBe(false);
});

it('recognises only the two global stylesheets', () => {
  expect(isGlobalStylesheet(join('apps', 'web', 'src', 'app', 'styles.css'))).toBe(true);
  expect(isGlobalStylesheet(join('apps', 'landing', 'src', 'app', 'styles.css'))).toBe(true);
  expect(isGlobalStylesheet(join('apps', 'web', 'src', 'shared', 'styles.css'))).toBe(false);
});

it('reports comments in web and landing files but not in the generated bindings', () => {
  withProject(
    {
      'apps/web/src/features/a/view.tsx': '// note\nexport const a = 1;',
      'apps/web/src/features/a/flow.md': '```mermaid\nsequenceDiagram\n  A->>B: x\n```',
      'apps/web/src/core/api/bindings/gen.ts': '// generated\nexport const g = 1;',
      'apps/landing/src/sections/x/index.ts': '/* note */\nexport const s = 1;',
    },
    (root) => {
      expect(locationsOf(root)).toEqual([
        `${join('apps', 'landing', 'src', 'sections', 'x', 'index.ts')}:1`,
        `${join('apps', 'web', 'src', 'features', 'a', 'view.tsx')}:1`,
      ]);
    },
  );
});

it('reports comments in the web browser tests', () => {
  withProject({ 'apps/web/e2e/specs/a.e2e.ts': '// note\nexport const a = 1;' }, (root) => {
    expect(locationsOf(root)).toEqual([`${join('apps', 'web', 'e2e', 'specs', 'a.e2e.ts')}:1`]);
  });
});

it('reports stray .css files in layer folders and comments in the global stylesheet', () => {
  withProject(
    {
      'apps/web/src/app/styles.css': '/* note */\n@import "tailwindcss";',
      'apps/web/src/shared/ui/button.css': '.a { color: red; }',
      'apps/landing/src/app/styles.css': '@import "tailwindcss";',
      'apps/landing/src/sections/x/x.css': '.a { color: red; }',
    },
    (root) => {
      expect(locationsOf(root)).toEqual([
        join('apps', 'landing', 'src', 'sections', 'x', 'x.css'),
        join('apps', 'web', 'src', 'app', 'styles.css:1'),
        join('apps', 'web', 'src', 'shared', 'ui', 'button.css'),
      ]);
    },
  );
});

it('reports comments in landing pages', () => {
  withProject({ 'apps/landing/src/pages/index.astro': '<!-- note -->\n<p>hi</p>' }, (root) => {
    expect(locationsOf(root)).toEqual([join('apps', 'landing', 'src', 'pages', 'index.astro:1')]);
  });
});

it('reports files and folders outside the layers', () => {
  withProject(
    {
      'apps/web/src/main.tsx': 'export const a = 1;',
      'apps/web/src/hooks/use-a.ts': 'export const a = 1;',
      'apps/landing/src/assets/a.txt': 'a',
      'apps/landing/src/story.ts': 'export const a = 1;',
    },
    (root) => {
      expect(locationsOf(root)).toEqual([
        join('apps', 'landing', 'src', 'story.ts'),
        join('apps', 'web', 'src', 'hooks'),
      ]);
    },
  );
});

it('requires a flow.md with a sequenceDiagram in every web feature', () => {
  withProject(
    {
      'apps/web/src/features/none/index.ts': 'export const a = 1;',
      'apps/web/src/features/plain/flow.md': 'no diagram',
      'apps/web/src/features/ok/flow.md': '```mermaid\nsequenceDiagram\n  A->>B: x\n```',
    },
    (root) => {
      expect(locationsOf(root)).toEqual([
        join('apps', 'web', 'src', 'features', 'none', 'flow.md'),
        join('apps', 'web', 'src', 'features', 'plain', 'flow.md'),
      ]);
    },
  );
});

it('finds function atoms that declare no lifetime', () => {
  const source = [
    "const a = runtime.fn(Effect.fn('a')(function* () {}));",
    "const b = Atom.keepAlive(runtime.fn(Effect.fn('b')(function* () {})));",
    "const c = runtime.fn(Effect.fn('c')(function* () {})).pipe(Atom.keepAlive);",
    "const d = Atom.setIdleTTL('400 millis')(runtime.fn(Effect.fn('d')(function* () {})));",
    "const e = Atom.family((key: string) => runtime.fn(Effect.fn('e')(function* () {})));",
    "const f = Effect.fn('f')(function* () {});",
  ].join('\n');
  expect(findFunctionAtomsWithoutLifetime(source)).toEqual([1, 5]);
});

it('reports a function atom without a lifetime in web source', () => {
  withProject(
    { 'apps/web/src/core/a.ts': "export const a = runtime.fn(Effect.fn('a')(function* () {}));" },
    (root) => {
      expect(locationsOf(root)).toEqual([`${join('apps', 'web', 'src', 'core', 'a.ts')}:1`]);
    },
  );
});

it('rejects Python comments and docstrings but allows tool directives', () => {
  const clean = [
    '#!/usr/bin/env python3',
    'import os  # noqa: F401',
    'value: int = "x"  # type: ignore[assignment]',
    'def run() -> None:  # pragma: no cover',
    '    text = "# not a comment"',
    '    return None',
  ].join('\n');
  const dirty = [
    '"""module doc"""',
    '# note',
    'def run() -> None:',
    '    """doc"""',
    '    return None',
  ];
  withProject(
    {
      'apps/api/reelforge/ok.py': clean,
      'apps/api/reelforge/bad.py': dirty.join('\n'),
    },
    (root) => {
      const bad = join('apps', 'api', 'reelforge', 'bad.py');
      expect(locationsOf(root)).toEqual([`${bad}:1`, `${bad}:2`, `${bad}:4`]);
    },
  );
});

it('rejects a bare noqa and a type: ignore without a code', () => {
  withProject(
    { 'apps/api/reelforge/bad.py': 'import os  # noqa\nx: int = "a"  # type: ignore\n' },
    (root) => expect(collectViolations(root)).toHaveLength(2),
  );
});

it('rejects a Python module longer than 300 lines', () => {
  withProject(
    {
      'apps/api/reelforge/long.py': `${'x = 1\n'.repeat(301)}`,
      'apps/api/reelforge/short.py': `${'x = 1\n'.repeat(300)}`,
    },
    (root) => {
      expect(locationsOf(root)).toEqual([join('apps', 'api', 'reelforge', 'long.py')]);
    },
  );
});
