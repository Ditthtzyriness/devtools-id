<div align="center">

# DevTools ID API

**Open-source developer utilities as a clean, fast REST API — no clone required to use, no AI API keys needed to run.**

TypeScript & Zod schema inference · Secret scanning with SARIF · Webhook signature verification · JWT inspector · Official Indonesian SKB holidays · Rupiah terbilang · Cron evaluator · JSON diff/JMESPath

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-85EA2D?logo=openapiinitiative&logoColor=black)](./src/index.ts)
[![Built with Hono](https://img.shields.io/badge/Built%20with-Hono-E36002?logo=hono&logoColor=white)](https://hono.dev)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FDitthtzyriness%2Fdevtools-id)

</div>

## Why this repo?

Most "public API" collections are closed-source, rate-limited black boxes behind a proprietary dashboard, or wrappers around paid AI keys. **DevTools ID** is different:

- **Zero API keys required to use** — public endpoints rate-limited fairly per IP.
- **Zero AI/API costs to run** — deterministic algorithms, Web Crypto, pure TypeScript.
- **Zero payload retention** — secrets, JWTs, and webhook payloads are processed in memory and never stored or logged.
- **AI-agent ready** — serves `/openapi.json` (OpenAPI 3.1) and `/llms.txt` with **no bot-blocking**, so coding agents can integrate without scraping HTML.
- **Deploy anywhere in 60 seconds** — Vercel (zero config), Docker, or any VPS.

## Instant tryout (no install)

Set `BASE_URL` to your own deployed instance (or `http://localhost:3000` after running locally):

```bash
export BASE_URL="http://localhost:3000"

# 1. JSON -> TypeScript + Zod + Go + Pydantic + SQL
curl -s -X POST "$BASE_URL/v1/schema/convert" \
  -H "Content-Type: application/json" \
  -d '{"sample":[{"id":1,"name":"Ada","bio":null},{"id":2,"name":"Budi","age":25,"bio":"dev"}],"rootName":"User","targets":["typescript","zod","go"]}'

# 2. Scan a git diff / .env for leaked secrets (returns masked findings + redacted text)
curl -s -X POST "$BASE_URL/v1/security/scan" \
  -H "Content-Type: application/json" \
  -d '{"content":"api_key = some-leaked-secret-value"}'

# 3. Check an official Indonesian holiday date
curl -s "$BASE_URL/v1/id/holidays?date=2026-08-17"

# 4. Rupiah terbilang
curl -s "$BASE_URL/v1/id/terbilang?value=125000&lang=id&currency=idr"
```

Interactive documentation (with **Try it** buttons) is always served at **`/docs`**, powered by Scalar.

## Endpoints

| Method | Path | What it does |
|---|---|---|
| `POST` | `/v1/schema/convert` | Infer TypeScript, Zod, JSON Schema 2020-12, Go structs, Pydantic v2, and SQL DDL (Postgres/MySQL) from a JSON sample. Merges arrays of objects for optional/nullable keys. |
| `POST` | `/v1/json/diff` | Compute RFC 6902 JSON Patch operations between two documents |
| `POST` | `/v1/json/patch` | Apply RFC 6902 JSON Patch operations immutably |
| `GET`/`POST` | `/v1/json/query` | Query JSON with JMESPath expressions |
| `POST` | `/v1/security/scan` | Detect 12+ secret patterns (AWS, GitHub, OpenAI, Anthropic, Stripe, Google, Slack, Telegram, PEM, DB URLs, JWTs, generic assignments). Outputs masked findings or **SARIF 2.1.0** + redacted content. Ignores placeholders. |
| `POST` | `/v1/webhook/verify` | Verify GitHub (`X-Hub-Signature-256`), Stripe (`t=...,v1=` with tolerance window), Midtrans (SHA-512 signature_key), or generic HMAC-SHA256. Constant-time comparison. |
| `GET`/`POST` | `/v1/auth/jwt/inspect` | UTF-8 safe JWT decode, `exp`/`nbf`/`iat` timing checks, `alg: none` warnings (never verifies signatures — decode only) |
| `POST` | `/v1/crypto/hash` | SHA-256 / SHA-384 / SHA-512 (hex or base64url) via Web Crypto |
| `POST` | `/v1/crypto/hmac` | HMAC-SHA256 / HMAC-SHA512 via Web Crypto |
| `GET` | `/v1/crypto/uuid` | Bulk UUID v4 and time-ordered **UUID v7** generation (RFC 9562) |
| `GET` | `/v1/id/holidays` | Official **2026 & 2027** Indonesian libur nasional & cuti bersama from SKB 3 Menteri (with source links), filterable by month/type, or single-day `isOffDay` checks |
| `GET`/`POST` | `/v1/id/terbilang` | Number-to-Indonesian words (terbilang), Rupiah formatting (`Rp 125.000`), sen support, and English words |
| `GET`/`POST` | `/v1/id/phone` | Normalize `08...` / `+62...` / `62...` phone numbers to E.164 & detect Indonesian carriers from public prefixes (pure offline prefix logic — no personal data lookups). Single or bulk (up to 1,000). |
| `GET`/`POST` | `/v1/utils/cron` | Parse 5-field cron (steps, ranges, lists, month/day names) and compute next runs in any IANA timezone (DST-safe) |
| `POST` | `/v1/utils/case` | Convert between camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, etc. |
| `POST` | `/v1/utils/base64` | UTF-8 safe Base64 & base64url encode/decode |
| `GET` | `/v1/http/status` & `/v1/http/status/{code}` | Searchable HTTP status code reference |
| `GET` | `/v1/request/inspect` | Echo IP, headers, Cloudflare/Vercel geo headers — great for debugging reverse proxies |

## Deploy your own instance

### Option A — Vercel (1 click, free tier friendly)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FDitthtzyriness%2Fdevtools-id)

Or via Vercel CLI:

```bash
npm install -g vercel
vercel        # Vercel auto-detects Hono from src/index.ts — zero config needed
```

No environment variables are required. Optional environment variables:

| Variable | Default | Description |
|---|---|---|
| `RATE_LIMIT_MAX` | `60` | Max requests per window per IP on `/v1/*` |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window in milliseconds |
| `UPSTASH_REDIS_REST_URL` | _(unset)_ | Optional: use Upstash Redis for distributed rate limiting across serverless instances |
| `UPSTASH_REDIS_REST_TOKEN` | _(unset)_ | Upstash REST token (if unset, falls back to built-in in-memory sliding window) |
| `MAX_BODY_BYTES` | `2097152` | Max request body size (2 MiB) |

### Option B — Docker (VPS, Fly.io, Railway, Koyeb, your homelab)

```bash
docker build -t devtools-id .
docker run -p 3000:3000 --env-file .env.example devtools-id
```

### Option C — Local development

Requires Node.js 20+:

```bash
npm install
npm run dev        # tsx watch src/server.ts on http://localhost:3000
npm test           # Vitest integration + unit tests
npm run typecheck  # strict TypeScript check
npm run build      # builds standalone dist/server.js for production
npm start          # runs dist/server.js
```

## Use from your code

### TypeScript / JavaScript client (zero extra deps)

The repo ships a tiny typed fetch wrapper at `src/client.ts`:

```ts
import { createClient } from './src/client';

const api = createClient({ baseUrl: 'https://your-deployment.vercel.app' });
const { outputs } = await api.convertSchema({ sample: { hello: 'world' }, targets: ['zod'] });
console.log(outputs.zod);
```

### Plain `fetch`

```ts
const res = await fetch(`${BASE_URL}/v1/security/scan`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ content: gitDiffText, format: 'sarif' }),
});
const sarif = await res.json();
```

### Python (`httpx` / `requests`)

```python
import httpx

resp = httpx.post(f"{BASE_URL}/v1/id/phone", json={"numbers": ["0812-3456-7890", "+62 813 1111 2222"]}, timeout=10)
print(resp.json())
```

More runnable examples live in [`examples/`](./examples).

## Use in CI (GitHub Code Scanning via SARIF)

```yaml
- name: Scan for leaked secrets via your DevTools ID instance
  run: |
    curl -s -X POST "$DEVTOOLS_URL/v1/security/scan" \
      -H "Content-Type: application/json" \
      -d "{\"content\": $(git diff HEAD~1 | jq -Rs .), \"format\": \"sarif\"}" > scan.sarif
```

## Privacy & Security

- **No database.** No request body is written to disk or a database by the application.
- **Secrets stay masked.** Findings never return full secret values — only a 4-character prefix hint and length.
- **Safe defaults.** Standard security headers, strict input length caps, CORS open for public API consumption, and per-IP rate limits on `/v1/*`.

> **Note for webhook/JWT endpoints:** `jwt/inspect` only decodes and inspects claims — it intentionally does **not** verify signatures. Always verify signatures inside your own backend for authentication decisions.

## Project structure

```text
src/
  index.ts          # OpenAPIHono app, middleware, /docs, /openapi.json, /llms.txt (Vercel entry)
  server.ts         # Node HTTP listener for Docker / VPS
  client.ts         # Lightweight fetch SDK
  lib/              # Pure engines (schema inference, secret scanner, cron parser, terbilang)
  modules/          # OpenAPI route definitions grouped by domain
tests/api.test.ts   # Vitest unit + HTTP integration tests
```

## Bahasa Indonesia (Ringkas)

**DevTools ID API** adalah kumpulan endpoint developer open-source (MIT) yang bisa dipakai langsung tanpa clone dan bisa di-deploy sendiri gratis di Vercel/Docker:

- **Konversi JSON → TypeScript, Zod, Go, Pydantic, SQL** tanpa butuh API key AI.
- **Scanner kebocoran secret** (`/v1/security/scan`) dengan output SARIF siap GitHub Code Scanning, semua token di-mask dan tidak disimpan.
- **Verifikasi signature webhook** GitHub, Stripe, Midtrans, dan HMAC umum.
- **Data libur nasional & cuti bersama resmi SKB 3 Menteri 2026 & 2027**, cek tanggal libur, **terbilang Rupiah**, dan **normalisasi nomor HP Indonesia** (hanya logika prefix, tidak mengambil data pribadi).
- **Ramah AI agent:** `/openapi.json` dan `/llms.txt` terbuka publik tanpa blokir bot.

Jalankan lokal: `npm install && npm run dev` lalu buka `http://localhost:3000/docs`.

## Roadmap

- [ ] OpenAPI spec breaking-change diff endpoint
- [ ] npm-published standalone client package
- [ ] Full Indonesian village (`kelurahan`/`kecamatan`) dataset module with lazy-loaded JSON
- [ ] Interactive landing page alongside Scalar docs

## License

MIT © [Leonardo Ditthtzyriness](https://github.com/Ditthtzyriness). Contributions welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md).
