#!/bin/sh
set -eu

bun run check
bunx turbo run lint check-types test build test:e2e
bun run check:conventions
bun run check:effect
bun run check:knip
bun run check:bindings
bun test scripts
