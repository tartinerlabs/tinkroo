# Tinkroo

A marketplace where customers order 3D prints from nearby Makers. A pnpm and Turborepo monorepo:

- `apps/web`: Next.js. The website, and the only backend (tRPC route handler, server actions, webhooks, workflows).
- `apps/mobile`: Expo. One app for customers and Makers.
- `packages/brand`, `packages/mesh`: brand values, and 3D file checks used by both apps.

`apps/web/AGENTS.md` and `apps/mobile/AGENTS.md` have framework notes. These rules cover both.

## Commands

Use pnpm for everything. Before finishing, run:

```bash
pnpm lint
pnpm check-types
pnpm test
```

Tests sit beside the code they cover. `*.test.ts` files need no database. `*.db.test.ts` files run the real migrations on a throwaway local Postgres, and refuse any other host.

## Layers

- tRPC procedures (for the app) and server actions (for the website) stay thin. Both call `apps/web/src/lib/data`, which has one file per area: `orders/`, `customer/`, `maker/` and `settings/`, with shared files beside them.
- Rules and input checks live in the data layer, so the website and the app follow the same ones. It returns `fail(...)` for expected problems instead of throwing.
- Database tables and Stripe are not touched from pages, components, tRPC procedures or server actions, except the waitlist form on the marketing page.
- Every customer and Maker feature ships on both the website and the app.

## Imports

- Import from the file that defines a symbol. No barrel files, and no re-exports to keep an old path working: update the callers. Biome checks this, and import cycles.
- The app bundles some `apps/web` files. They must not import server code. `lib/data/catalogue.ts` and `lib/data/pricing.ts` are two of them. When the app starts or stops importing one, update the paths in `apps/mobile/.eas/workflows/deploy.yml`, or changes to it won't reach phones.

## Installed apps

Phones keep running older versions against the live server, so:

- Keep the names, inputs and result shapes of tRPC procedures the app calls. Add a new one next to the old one instead of changing it.
- Don't tighten an input limit in the tRPC router. Check it in the data layer and return a message.
- A new value in a server list, such as an order status, needs an app version that accepts unknown values first.
- Changing `scripts`, native packages or app config in `apps/mobile` can force a full store build instead of an over-the-air update.

## Database and workflows

- Migrations run while the previous version is still serving. Add in one deploy, and drop or rename in a later one.
- Sleeping workflow runs keep the code they started with. Wait for them to finish before removing something they use, and keep workflow file and function names.
- `apps/web/src/db/schema/auth.ts` is generated. Never edit it by hand.
- Never change a Stripe idempotency key format.

## Names

Say "Maker" for people with printers, and use `maker` in new code. Older code still says `owner`.
