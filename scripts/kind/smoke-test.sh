#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

kubectl -n floyage wait --for=condition=Available deployments --all --timeout=300s
node scripts/kind/smoke-test.mjs
kubectl -n floyage get pods -o wide
