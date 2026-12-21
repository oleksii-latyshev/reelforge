#!/bin/sh
set -eu

OLLAMA_START_TIMEOUT_S=30

is_running() {
  ollama ps >/dev/null 2>&1
}

start_in_background() {
  mkdir -p jobs
  nohup ollama serve >jobs/ollama.log 2>&1 &
  waited_s=0
  until is_running; do
    if [ "$waited_s" -ge "$OLLAMA_START_TIMEOUT_S" ]; then
      echo "Ollama did not start in ${OLLAMA_START_TIMEOUT_S} s. See jobs/ollama.log." >&2
      exit 1
    fi
    sleep 1
    waited_s=$((waited_s + 1))
  done
}

script_model() {
  uv run --frozen --all-packages python -c \
    'from reelforge.modules.providers.infra.local.ollama import DEFAULT_MODEL; print(DEFAULT_MODEL)'
}

is_running || start_in_background
model=$(script_model)
ollama show "$model" >/dev/null 2>&1 || ollama pull "$model"
