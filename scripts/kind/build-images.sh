#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ -f apps/web/.env.local ]]; then
  set -a
  source apps/web/.env.local
  set +a
fi

: "${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:=}"

echo "Building Floyage API image"
docker build -f Dockerfile.api -t floyage-api:kind .

echo "Building Floyage worker image"
docker build -f Dockerfile.worker -t floyage-worker:kind .

echo "Building Floyage web image"
docker build \
  -f Dockerfile.web \
  -t floyage-web:kind \
  --build-arg NEXT_PUBLIC_API_URL=http://localhost:30081 \
  --build-arg NEXT_PUBLIC_TEMPORAL_UI_URL=http://localhost:30088 \
  --build-arg "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}" \
  .

echo "Built floyage-api:kind, floyage-worker:kind, and floyage-web:kind"
