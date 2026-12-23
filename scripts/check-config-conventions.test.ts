import { expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findScannedComments } from './check-config-conventions';
import { collectViolations } from './check-conventions';
import { findShellComments, findTomlComments, findYamlComments } from './find-hash-comments';

const SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1';

function locationsIn(files: Record<string, string>): string[] {
  const root = mkdtempSync(join(tmpdir(), 'conventions-'));
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    return collectViolations(root)
      .map((violation) => violation.location)
      .sort();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function linesOf(hits: { readonly line: number }[]): number[] {
  return hits.map((hit) => hit.line);
}

it('finds full-line and trailing comments in YAML', () => {
  const source = ['# one', 'a: 1 # two', "b: it's # three", '  - c # four'].join('\n');
  expect(linesOf(findYamlComments(source))).toEqual([1, 2, 3, 4]);
});

it('ignores a hash inside YAML strings, words and block scalars', () => {
  const source = [
    'a: "x # y"',
    "b: ['# z', c#d]",
    'd: "spans',
    '  # lines"',
    'e: |',
    '  ## Heading',
    '',
    '  # text',
    '- f: >-',
    '    # folded',
    `g: \${{ !cancelled() }}`,
  ].join('\n');
  expect(findYamlComments(source)).toEqual([]);
});

it('reads a YAML run block as shell', () => {
  const source = ['- run: |', '    echo "# data"', '    ls # trailing', 'b: 1 # after'].join('\n');
  expect(linesOf(findYamlComments(source))).toEqual([3, 4]);
});

it('allows only the version after a pinned action', () => {
  const allowed = [`- uses: actions/checkout@${SHA} # v7.0.1`, `  uses: a/b/c@${SHA} # v6`];
  expect(findYamlComments(allowed.join('\n'))).toEqual([]);
  const refused = [
    `- uses: actions/checkout@${SHA} # pinned`,
    '- uses: actions/checkout@v7 # v7.0.1',
    `- uses: actions/checkout@${SHA} # v7.0.1 because`,
  ];
  expect(linesOf(findYamlComments(refused.join('\n')))).toEqual([1, 2, 3]);
});

it('finds TOML comments outside strings only', () => {
  const source = [
    'a = "# no" # yes',
    "b = '# no'",
    'c = """',
    '# no \\""" # no',
    '"""',
    "d = '''",
    '# no',
    "'''",
    '# yes',
    'e = ["x#y"]',
  ].join('\n');
  expect(linesOf(findTomlComments(source))).toEqual([1, 9]);
});

it('finds shell comments and allows the shebang', () => {
  const source = ['#!/bin/sh', '# one', 'ls;# two', `echo $# \${#a} \${a#b} a#b \\# c`].join('\n');
  expect(linesOf(findShellComments(source))).toEqual([2, 3]);
});

it('ignores a hash inside shell strings and heredocs', () => {
  const source = [
    "echo '# no' \"# no",
    '# still a string"',
    'cat <<-END > notes.md',
    '## Heading',
    'END',
    'ls # yes',
  ].join('\n');
  expect(linesOf(findShellComments(source))).toEqual([6]);
});

it('finds comments in GritQL but not in its snippets', () => {
  const source = ['language js', '// one', 'or { `// no`, `$a` } /* two */'].join('\n');
  expect(linesOf(findScannedComments(source))).toEqual([2, 3]);
});

it('reads configs, scripts and tooling sources across the repository', () => {
  const locations = locationsIn({
    '.claude/hooks/a.sh': '# x\n',
    '.github/workflows/a.yml': '# x\n',
    'apps/api/pyproject.toml': '# x\n',
    'apps/api/scripts/a.py': '# x\n',
    'apps/landing/astro.config.ts': '// x\n',
    'apps/landing/scripts/a.ts': '// x\n',
    'apps/web/dev/a.ts': '/** x */\nexport const a = 1;\n',
    'apps/web/index.html': '<!-- x -->\n',
    'apps/web/tsconfig.json': '{} // x\n',
    'biome/plugins/a.grit': '// x\n',
    'lefthook.yml': '# x\n',
    'scripts/a.py': '"""x"""\n',
    'scripts/a.ts': '// x\n',
    'apps/landing/public/demo/a.yml': '# x\n',
    'node_modules/a/a.yml': '# x\n',
  });
  expect(locations).toEqual([
    '.claude/hooks/a.sh:1',
    '.github/workflows/a.yml:1',
    'apps/api/pyproject.toml:1',
    'apps/api/scripts/a.py:1',
    'apps/landing/astro.config.ts:1',
    'apps/landing/scripts/a.ts:1',
    'apps/web/dev/a.ts:1',
    'apps/web/index.html:1',
    'apps/web/tsconfig.json:1',
    'biome/plugins/a.grit:1',
    'lefthook.yml:1',
    'scripts/a.py:1',
    'scripts/a.ts:1',
  ]);
});

it('allows a shebang and the inline metadata of a standalone uv script', () => {
  const script = [
    '#!/usr/bin/env python3',
    '# /// script',
    '# dependencies = [',
    '#     "torch",',
    '# ]',
    '#',
    '# ///',
    '# not metadata',
  ].join('\n');
  expect(locationsIn({ 'apps/api/scripts/a.py': script })).toEqual(['apps/api/scripts/a.py:8']);
});

it('flags an unclosed inline metadata block', () => {
  const script = '# /// script\n# dependencies = []\nimport os\n';
  expect(locationsIn({ 'apps/api/scripts/a.py': script })).toHaveLength(2);
});

it('applies no module length limit to standalone scripts', () => {
  const script = 'a = 1\n'.repeat(400);
  expect(locationsIn({ 'apps/api/scripts/a.py': script })).toEqual([]);
});
