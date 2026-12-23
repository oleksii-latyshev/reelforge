import type { CommentHit } from './conventions-shared';

const PINNED_ACTION_VERSION = /^\s*(-\s+)?uses:\s+[\w.-]+(\/[\w.-]+)+@[0-9a-f]{40} # v\d+(\.\d+)*$/;
const YAML_BLOCK_HEADER = /(^|:\s|-\s)\s*[|>][-+0-9]*$/;
const YAML_KEY_INDENT = /^ *(?:- +(?![|>]))*/;
const YAML_SHELL_KEY = /^\s*(-\s+)?run:/;
const YAML_QUOTE_MAY_OPEN_AFTER = /(^|[:\-[{,?])\s*$/;
const SHELL_WORD_BOUNDARY = /[\s;&|()]/;
const SHELL_HEREDOC = /(?<!<)<<-?\s*["']?([A-Za-z_]\w*)/;

type Quote = '' | '"' | "'";
type LineScan = { readonly comment: number; readonly quote: Quote };
type Scanner = (line: string, quote: Quote) => LineScan;

function quoteAfter(open: Quote, character: string, mayOpen: () => boolean): Quote {
  if (open) return character === open ? '' : open;
  return (character === '"' || character === "'") && mayOpen() ? character : '';
}

function scanLine(
  line: string,
  quote: Quote,
  opensQuote: (before: string) => boolean,
  startsComment: (before: string) => boolean,
): LineScan {
  let open = quote;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index] ?? '';
    if (character === '\\' && open !== "'") index += 1;
    else if (!open && character === '#' && startsComment(line.slice(0, index))) {
      return { comment: index, quote: '' };
    } else open = quoteAfter(open, character, () => opensQuote(line.slice(0, index)));
  }
  return { comment: -1, quote: open };
}

const scanShellLine: Scanner = (line, quote) =>
  scanLine(
    line,
    quote,
    () => true,
    (before) => before === '' || SHELL_WORD_BOUNDARY.test(before.slice(-1)),
  );

const scanYamlLine: Scanner = (line, quote) =>
  scanLine(
    line,
    quote,
    (before) => YAML_QUOTE_MAY_OPEN_AFTER.test(before),
    (before) => before === '' || /\s$/.test(before),
  );

function shellHits(lines: readonly string[], firstLine: number): CommentHit[] {
  const hits: CommentHit[] = [];
  let quote: Quote = '';
  let heredocEnd: string | null = null;
  for (const [index, line] of lines.entries()) {
    if (heredocEnd !== null) {
      if (line.trim() === heredocEnd) heredocEnd = null;
      continue;
    }
    const scan = scanShellLine(line, quote);
    quote = scan.quote;
    const code = scan.comment === -1 ? line : line.slice(0, scan.comment);
    heredocEnd = SHELL_HEREDOC.exec(code)?.[1] ?? null;
    if (scan.comment !== -1) {
      hits.push({ line: firstLine + index, text: line.slice(scan.comment) });
    }
  }
  return hits;
}

export function findShellComments(source: string): CommentHit[] {
  return shellHits(source.split('\n'), 1).filter(
    (hit) => !(hit.line === 1 && hit.text.startsWith('#!')),
  );
}

function blockEnd(lines: readonly string[], start: number, keyIndent: number): number {
  let end = start;
  while (end < lines.length) {
    const line = lines[end] ?? '';
    if (line.trim() !== '' && line.length - line.trimStart().length <= keyIndent) break;
    end += 1;
  }
  return end;
}

export function findYamlComments(source: string): CommentHit[] {
  const lines = source.split('\n');
  const hits: CommentHit[] = [];
  let quote: Quote = '';
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    const scan = scanYamlLine(line, quote);
    quote = scan.quote;
    if (scan.comment !== -1 && !PINNED_ACTION_VERSION.test(line)) {
      hits.push({ line: index + 1, text: line.slice(scan.comment) });
    }
    index += 1;
    const code = scan.comment === -1 ? line : line.slice(0, scan.comment);
    if (quote || !YAML_BLOCK_HEADER.test(code.trimEnd())) continue;
    const end = blockEnd(lines, index, YAML_KEY_INDENT.exec(line)?.[0].length ?? 0);
    if (YAML_SHELL_KEY.test(line)) hits.push(...shellHits(lines.slice(index, end), index + 1));
    index = end;
  }
  return hits;
}

function endOfTomlString(source: string, start: number): number {
  const quote = source[start] ?? '';
  const triple = quote.repeat(3);
  const delimiter = source.startsWith(triple, start) ? triple : quote;
  let index = start + delimiter.length;
  while (index < source.length && !source.startsWith(delimiter, index)) {
    index += quote === '"' && source[index] === '\\' ? 2 : 1;
  }
  return index + delimiter.length;
}

export function findTomlComments(source: string): CommentHit[] {
  const hits: CommentHit[] = [];
  let line = 1;
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    let next = index + 1;
    if (character === '"' || character === "'") next = endOfTomlString(source, index);
    else if (character === '#') {
      const newline = source.indexOf('\n', index);
      next = newline === -1 ? source.length : newline;
      hits.push({ line, text: source.slice(index, next) });
    }
    line += source.slice(index, next).split('\n').length - 1;
    index = next;
  }
  return hits;
}
