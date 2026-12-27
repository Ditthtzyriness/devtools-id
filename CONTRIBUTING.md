# Contributing to DevTools ID

Thanks for helping make developer tools better for everyone!

## Ground rules

1. **Keep endpoints deterministic and stateless.** Avoid external paid API dependencies for core utilities.
2. **Never store user payloads.** Especially for security/JWT/webhook endpoints.
3. **Safety first.** Do not contribute spam, OTP flooding, credential stuffing, or personal-data lookup features. PRs containing those will be closed.
4. **Use Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `perf:`) so release automation works smoothly.

## Adding a new endpoint

1. Create or edit a module in `src/modules/<domain>.ts` using `createRoute` + Zod schemas (import `z` from `src/lib/z.ts`).
2. Put pure computation logic in `src/lib/` so it can be unit-tested without HTTP.
3. Declare realistic `200` and error responses with `...errorResponses` from `src/lib/schemas.ts`.
4. Mount the router in `src/index.ts` with `app.route('/', yourRouter)`.
5. Add tests in `tests/api.test.ts`.
6. Run checks before pushing:

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

Your endpoint will automatically show up in `/docs`, `/openapi.json`, and `/llms.txt`.

## Commit messages

```text
feat(id): add Indonesian postal code lookup
fix(webhook): handle empty Stripe signature list
docs(readme): clarify Vercel deployment steps
```
