#!/usr/bin/env bash
# Runs the chatbot accuracy evaluation and writes a PDF report.
#
#   ./scripts/run-eval.sh            offline tests, then the live eval (needs .env.local keys)
#   ./scripts/run-eval.sh offline    offline tests only (no API keys needed)
#
# Output: eval-results/accuracy-report.pdf and eval-results/accuracy-results.json

set -euo pipefail

cd "$(dirname "$0")/.."

mode="${1:-full}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required (v20 or newer). Install it from https://nodejs.org and re-run." >&2
  exit 1
fi

node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$node_major" -ge 25 ]; then
  export NODE_OPTIONS="${NODE_OPTIONS:-} --no-experimental-webstorage"
fi

if [ ! -d node_modules ]; then
  echo "==> Installing dependencies"
  npm ci
fi

echo "==> Offline checks: guardrails and the 35-question golden set (no network)"
npm test

if [ "$mode" = "offline" ]; then
  echo "==> Offline checks passed. Skipping the live eval."
  exit 0
fi

if [ ! -f .env.local ]; then
  echo "" >&2
  echo "The live eval needs real API keys in .env.local (see .env.example):" >&2
  echo "  GOOGLE_GENERATIVE_AI_API_KEY, PINECONE_API_KEY, PINECONE_INDEX" >&2
  echo "Without them, run: ./scripts/run-eval.sh offline" >&2
  exit 1
fi

echo "==> Live eval: 35 questions against the real Pinecone index and Gemini."
echo "    Questions are paced to respect Gemini's free-tier rate limit, so this takes about 3 minutes."
npm run eval

echo ""
echo "==> Done. PDF report: $(pwd)/eval-results/accuracy-report.pdf"
