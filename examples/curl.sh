#!/usr/bin/env bash
set -euo pipefail
BASE_URL="${BASE_URL:-http://localhost:3000}"

echo "== JSON -> Zod & TypeScript =="
curl -s -X POST "$BASE_URL/v1/schema/convert" \
  -H "Content-Type: application/json" \
  -d '{"sample":{"id":1,"name":"Ada","tags":["admin"]},"targets":["typescript","zod"]}'
echo

echo "== Secret scan =="
curl -s -X POST "$BASE_URL/v1/security/scan" \
  -H "Content-Type: application/json" \
  -d '{"content":"aws_key = \"AKIA1234567890ABCDEF\""}'
echo

echo "== Terbilang =="
curl -s "$BASE_URL/v1/id/terbilang?value=250000&currency=idr"
echo
