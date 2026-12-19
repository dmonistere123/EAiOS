#!/usr/bin/env bash
# Optional Projects activation only; never call the base installer from this entry point.
set -euo pipefail
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$script_dir/../scripts/enable-projects.mjs" "$@"
