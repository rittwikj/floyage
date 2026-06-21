#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CLUSTER_NAME="${KIND_CLUSTER_NAME:-floyage}"
SKIP_BUILD=false

if [[ "${1:-}" == "--diagnose" ]]; then
  kubectl -n floyage get pods -o wide
  kubectl -n floyage describe pod -l app=floyage-worker
  kubectl -n floyage logs deployment/floyage-worker --all-containers --tail=200
  exit 0
fi

if [[ "${1:-}" == "--smoke" ]]; then
  scripts/kind/smoke-test.sh
  exit 0
fi

if [[ "${1:-}" == "--skip-build" ]]; then
  SKIP_BUILD=true
fi

for command in docker kind kubectl; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "Missing required command: $command" >&2
    exit 1
  fi
done

cd "$ROOT_DIR"

if ! kind get clusters | grep -qx "$CLUSTER_NAME"; then
  kind create cluster --name "$CLUSTER_NAME" --config deploy/kind/cluster.yaml
fi

if [[ "$SKIP_BUILD" == false ]]; then
  scripts/kind/build-images.sh
fi

kind load docker-image --name "$CLUSTER_NAME" \
  floyage-api:kind floyage-worker:kind floyage-web:kind

kubectl apply -f deploy/k8s/namespace.yaml

if [[ -f apps/api/.env ]]; then
  set -a
  source apps/api/.env
  set +a
fi
if [[ -f apps/web/.env.local ]]; then
  set -a
  source apps/web/.env.local
  set +a
fi

: "${CLERK_SECRET_KEY:=not-configured}"
: "${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:=}"
: "${STRIPE_SECRET_KEY:=sk_test_not_configured}"
: "${STRIPE_WEBHOOK_SECRET:=whsec_not_configured}"
: "${FLIGHTAWARE_API_KEY:=not-configured}"

kubectl -n floyage create secret generic floyage-app-secrets \
  --from-literal=DATABASE_URL='postgresql://postgres:password@floyage-postgres:5432/floyage?schema=public' \
  --from-literal="CLERK_SECRET_KEY=${CLERK_SECRET_KEY}" \
  --from-literal="NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}" \
  --from-literal="STRIPE_SECRET_KEY=${STRIPE_SECRET_KEY}" \
  --from-literal="STRIPE_WEBHOOK_SECRET=${STRIPE_WEBHOOK_SECRET}" \
  --from-literal="FLIGHTAWARE_API_KEY=${FLIGHTAWARE_API_KEY}" \
  --dry-run=client -o yaml | kubectl apply -f -

kubectl apply -k deploy/k8s

# Local kind images intentionally use stable tags. Restart application workloads
# so a rebuilt image loaded into the node is always picked up on redeploy.
kubectl -n floyage rollout restart \
  deployment/floyage-api deployment/floyage-worker deployment/floyage-web

kubectl -n floyage rollout status deployment/floyage-postgres --timeout=180s
kubectl -n floyage rollout status deployment/floyage-temporal --timeout=300s
kubectl -n floyage rollout status deployment/floyage-temporal-ui --timeout=180s
kubectl -n floyage rollout status deployment/floyage-api --timeout=300s
kubectl -n floyage rollout status deployment/floyage-worker --timeout=300s
kubectl -n floyage rollout status deployment/floyage-web --timeout=300s

scripts/kind/smoke-test.sh
