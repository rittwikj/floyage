#!/bin/bash
# Floyage — one-shot GitHub push script
# Usage: bash push-to-github.sh YOUR_GITHUB_USERNAME

set -e

USERNAME=${1:-"YOUR_USERNAME"}

if [ "$USERNAME" = "YOUR_USERNAME" ]; then
  echo ""
  echo "Usage: bash push-to-github.sh YOUR_GITHUB_USERNAME"
  echo ""
  echo "Example: bash push-to-github.sh djk"
  exit 1
fi

echo ""
echo "🚀 Floyage → GitHub setup"
echo "   Username: $USERNAME"
echo "   Repo:     https://github.com/$USERNAME/floyage"
echo ""

# Init git if not already done
if [ ! -d ".git" ]; then
  git init
  echo "✅ Git initialized"
fi

# Configure git identity if not set
if [ -z "$(git config user.email)" ]; then
  echo "⚠️  Git identity not configured. Setting defaults..."
  git config user.email "you@example.com"
  git config user.name "Floyage Dev"
  echo "   Edit with: git config --global user.email you@your-email.com"
fi

# Stage all files
git add .

# Verify no .env files are staged
ENV_FILES=$(git diff --cached --name-only | grep -E "^\.env$|\.env\." || true)
if [ -n "$ENV_FILES" ]; then
  echo ""
  echo "❌ ERROR: .env files are staged. Unstaging and aborting."
  echo "   Files: $ENV_FILES"
  git reset HEAD .
  exit 1
fi

# Commit
git commit -m "feat: initial Floyage monorepo

- Turborepo monorepo: apps/web, apps/api, apps/worker
- Shared packages: @floyage/db, @floyage/types, @floyage/eu261
- Prisma schema: users, bookings, disruptions, recovery_runs, claims
- Temporal workflow: 6-step recovery pipeline skeleton
- EU261 eligibility engine with CJEU case law
- FlightAware webhook handler scaffold
- NLP search via Claude API
- Stripe billing + BIN detection
- Docker Compose: Postgres + Temporal + Temporal UI
- Full .env.example files for all apps
- Smoke test for all external services"

# Set remote
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$USERNAME/floyage.git"

# Push
git branch -M main
git push -u origin main

echo ""
echo "✅ Pushed to https://github.com/$USERNAME/floyage"
echo ""
echo "Next steps:"
echo "  1. Go to https://github.com/$USERNAME/floyage"
echo "  2. Settings → Branches → Add branch ruleset → protect main"
echo "  3. Settings → Secrets → add your API keys for CI"
echo ""
