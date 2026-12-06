#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"
kill_tree() {
  local pid="$1"
  local child
  while read -r child; do
    [[ -n "$child" ]] || continue
    kill_tree "$child"
  done < <(ps -o pid= --ppid "$pid" 2>/dev/null || true)
  kill "$pid" 2>/dev/null || true
}
PIDS=()
while read -r pid; do
  [[ -n "$pid" ]] || continue
  cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
  [[ "$cwd" == "$ROOT_DIR" || "$cwd" == "$ROOT_DIR"/* ]] || continue
  cmdline="$(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null || true)"
  if [[ "$cmdline" == *"npm run dev"* || "$cmdline" == *"ng serve"* ]]; then
    PIDS+=("$pid")
  fi
done < <(pgrep -f 'npm run dev|ng serve' 2>/dev/null || true)
if ((${#PIDS[@]} == 0)); then
  printf 'home-front: no hay ng serve / npm run dev en ejecución.\n'
  exit 0
fi
printf 'home-front: deteniendo %s proceso(s)...\n' "${#PIDS[@]}"
for pid in "${PIDS[@]}"; do
  kill_tree "$pid"
done
deadline=$((SECONDS + 10))
while ((SECONDS < deadline)); do
  alive=0
  for pid in "${PIDS[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      alive=1
      break
    fi
  done
  ((alive == 0)) && break
  sleep 0.2
done
for pid in "${PIDS[@]}"; do
  if kill -0 "$pid" 2>/dev/null; then
    kill -9 "$pid" 2>/dev/null || true
  fi
done
printf 'home-front: detenido.\n'
