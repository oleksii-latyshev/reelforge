#!/bin/sh
set -eu

bun run check
bunx turbo run lint check-types test build
bun run check:conventions
bun run check:knip
bun test scripts
