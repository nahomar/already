## What changed

<!-- One-sentence summary -->

## Why

<!-- The problem this solves. Link to issue if applicable. -->

## How

<!-- The approach. Notable decisions, trade-offs, alternatives considered. -->

## Verification

- [ ] `npm run test:e2e` passes
- [ ] New endpoints have integration tests in `server/tests/integration.ts`
- [ ] TypeScript compiles cleanly (`npm run build`)
- [ ] No new secrets hardcoded
- [ ] Audit log signatures remain intact (`GET /api/finance/audit/verify`)

## Deployment notes

<!-- Does this require:
   - A new env var? (add to .env.example + DEPLOYMENT.md)
   - A DB migration? (add new .sql file to server/src/db/migrations/)
   - An app rebuild? (noted here)
-->
