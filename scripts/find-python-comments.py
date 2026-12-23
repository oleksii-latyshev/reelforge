import ast
import io
import json
import re
import sys
import tokenize

TOOL_DIRECTIVE = re.compile(
    r"^#\s*("
    r"noqa:\s*[A-Z]+[0-9]+(\s*,\s*[A-Z]+[0-9]+)*"
    r"|type:\s*ignore\[[^\]]+\]"
    r"|pragma:\s*no cover"
    r")\s*$"
)
SHEBANG = re.compile(r"^#!")
INLINE_SCRIPT_METADATA = re.compile(r"^# /// script\n(?:#(?: .*)?\n)+?# ///$", re.MULTILINE)


def inline_metadata_lines(source):
    lines = set()
    for block in INLINE_SCRIPT_METADATA.finditer(source):
        first = source.count("\n", 0, block.start()) + 1
        lines.update(range(first, first + block.group().count("\n") + 1))
    return lines


def comment_hits(source):
    hits = []
    metadata = inline_metadata_lines(source)
    tokens = tokenize.generate_tokens(io.StringIO(source).readline)
    for token in tokens:
        if token.type != tokenize.COMMENT:
            continue
        line = token.start[0]
        if line == 1 and SHEBANG.match(token.string):
            continue
        if line in metadata or TOOL_DIRECTIVE.match(token.string):
            continue
        hits.append({"line": line, "message": "comment is not allowed: " + token.string})
    return hits


def docstring_hits(source):
    hits = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        first = node.body[0] if node.body else None
        is_string = (
            isinstance(first, ast.Expr)
            and isinstance(first.value, ast.Constant)
            and isinstance(first.value.value, str)
        )
        if is_string:
            hits.append({"line": first.lineno, "message": "docstring is not allowed"})
    return hits


def main(paths):
    result = []
    for path in paths:
        with open(path, encoding="utf-8") as handle:
            source = handle.read()
        for hit in comment_hits(source) + docstring_hits(source):
            result.append({"path": path, **hit})
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main(sys.argv[1:])
