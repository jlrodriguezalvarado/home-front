# Cart delete survives navigation and price refresh

- Plan date: 2026-12-23 (America/Caracas)
- Status: completed
- Repositories: home-front
- Approved by: user (“apruebo” after cart race review)
- Branch: `feature/cart-delete-sync-race` from `develop` (home-front only; Jose / `jlrodriguez`, local or cloud)
- Merge target: `develop` after QA, only when authorized (never implement on `develop`)

## Context and outcome

Users report that they delete a product in the cart, go to Products, and when they return the deleted product is back. Local delete works; a later server response (`refresh-prices` on cart enter, or an in-flight `PUT /carts/current/`) replaces the local cart with a stale snapshot.

Observable outcome: after deleting a cart line, leaving to Products and coming back, the line stays gone, including when price refresh is slow.

## Knowledge constraints (from jose-knowledge-base)

- Study before changing; reuse existing helpers (`CartService`, `CartStorageService`, `CartRepository`). Do not add a second cart store.
- Feature branch `feature/<slug>` from `develop`; do not implement on `develop`.
- No `window.confirm` / `alert` for business UI.
- OpenAPI/Swagger local only; this change does not touch the HTTP contract.
- Compact formatting: no extra blank lines between consecutive statements.
- Code comments in English.

## Scope

### API

- No-change. `PUT /api/carts/current/` and `POST /api/carts/current/refresh-prices/` stay as they are. Django already returns the current cart after refresh; the client must not treat that payload as a membership rewrite after a local delete.

### Frontend

- `CartService`: price refresh updates prices/snapshots of lines that still exist locally; it does not re-add or restore deleted lines or overwrite local quantities.
- Ignore stale `PUT` / refresh responses when the local cart mutated while the request was in flight.
- If mutations happen during an in-flight `PUT`, queue another sync of the current local state when the in-flight request finishes.
- `replaceFromDraft` remains a full replace (basket comparison load-to-cart).
- `syncFromServer` on app start may still prefer a non-empty server cart (multi-device). Out of scope unless needed to keep the SPA acceptance criteria.
- Regression specs in `cart.service.spec.ts` for the reported race and the in-flight PUT race.

## Contracts and compatibility

- Unchanged. No OpenAPI regeneration.

## Data, tasks, caching, and security

- Keep `localStorage` key `shopping_cart_items_v4`. Persist local mutations immediately as today.
- Do not cache authenticated cart responses in the service worker.
- Logout still clears in-memory cart via `resetLocalState`.

## Acceptance criteria

- [x] Delete a cart line, navigate away and back (cart `refreshPricesIfNeeded`): the deleted line stays gone even if refresh returns the old server cart.
- [x] Quantity change or delete while `PUT` is in flight is not overwritten by the stale PUT response; a follow-up sync sends the current local cart.
- [x] Price refresh still updates price/snapshot/`priceUpdatedAt` for lines that remain in the local cart.
- [x] `replaceFromDraft` still replaces the whole cart.
- [x] Existing cart specs keep passing.

## Verification plan

- Targeted: `cart.service.spec.ts` (and related cart specs if touched).
- Full front matrix from `.agents/policies/angular-frontend.md`: `npx tsc -p tsconfig.app.json --noEmit`, `npx tsc -p tsconfig.spec.json --noEmit`, `npm run api:types:check`, `npm run lint`, `npm run test:ci`, `npm run build:prod`.
- Independent `qa` after implementation.

## Risks and non-goals

- Non-goal: API revision tokens, multi-device conflict UI, changing `syncFromServer` server-wins on cold start.
- Risk: merging prices by `apiId`/`id`; keep using the same match already used in `syncProductSnapshot`.
- Risk: follow-up sync loops; queue at most one extra push after the in-flight PUT, using the latest local snapshot.

## Approved amendments

- None.

---

## Final result

- Completion date: 2026-12-23 (America/Caracas)
- QA verdict: PASS

### Delivered

- home-front: `CartService` keeps local membership/quantities when `refresh-prices` or an in-flight `PUT` returns a stale cart; price refresh merges snapshots onto remaining local lines; mutations during PUT queue a follow-up sync. Regression specs cover the reported delete/refresh race and the in-flight PUT race.
- home-api: unchanged.

### Deviations from approved plan

- None.

### Verification evidence

- `git diff --check` — clean
- `npx tsc -p tsconfig.app.json --noEmit` — OK
- `npx tsc -p tsconfig.spec.json --noEmit` — OK
- `npm run api:types:check` — FAIL, pre-existing on `develop` (`schema.ts` identical to `develop`; this change did not touch OpenAPI)
- `npm run lint` — 0 errors, 4 pre-existing warnings
- `npm run test:ci` (Node 22.22.3) — TOTAL: 197 SUCCESS
- `npm run build:prod` — OK; warning: initial bundle 517.06 kB exceeded 500 kB budget; CommonJS warning for `jszip`
- Live browser cart flow — not run: local API/front were not listening. Race covered by `cart.service.spec.ts`.

### Migrations and contracts

- No migrations. HTTP contract unchanged. Generated types not regenerated.

### Commits

- None (not requested).

### Residual risks and follow-up

- Cold start `syncFromServer` still prefers a non-empty server cart (explicit non-goal). A delete that never reached the API before a full reload can still come back.
- Pre-existing OpenAPI types drift and initial bundle budget warning.

### Harness improvements

- None.

### External actions

- Push: no
- Merge: no
- Deploy: no
- Production migrations: no
