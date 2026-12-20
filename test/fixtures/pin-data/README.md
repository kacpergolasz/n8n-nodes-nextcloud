# Pin-data fixtures

Ready-to-paste n8n pin-data for the suite entities, so node output can be tested in
the editor without a live Nextcloud:

| App   | Entities                      |
| ----- | ----------------------------- |
| Deck  | board, stack, card            |
| News  | folder, feed, item            |
| Files | directory entry, parsed share |

Each file under `deck/`, `news/` and `files/` is an array of
`{ "json": <entity> }` items, the shape n8n's pin-data flow expects. The fixtures
are built by typed factories in [`factories.ts`](./factories.ts), seeded with
`faker.seed()` so output is deterministic, and checked against the real entity
types (including the Deck repository Zod schemas) by `pinData.test.ts`.

## Regenerate

```sh
npm ci
npm run fixtures:pin
```

The generator runs TypeScript directly through Node's built-in type stripping, so it
needs Node 22.18 or newer (the repo's CI and n8n use Node 24).

The command rewrites every committed fixture from the factories. Commit the
result; `npm test` fails if the committed files drift from factory output.

## Paste into an OUTPUT pin

1. Open a workflow in the n8n editor and open the node whose output you want to
   mock.
2. Switch to the node's **OUTPUT** panel, pin the output, and open the JSON editor
   (**Edit Output** / expression JSON view).
3. Paste the whole contents of one fixture file — the array of `{ "json": … }`
   items — and save.

n8n renders the pinned items in table/JSON view and passes them to downstream
nodes, so the node itself does not run against Nextcloud.

## Add an entity

1. Add the entity type to `PinEntities` and a factory `(overrides?: Partial<T>) => T`
   to `factories` in [`factories.ts`](./factories.ts). Seed it with its own
   constant id (`faker.seed(...)`) so existing fixtures keep their output.
2. Add the output path to `pinDataTargets` in the same file.
3. Add a `expectTypeOf(factories.<entity>()).toEqualTypeOf<Entity>()` assertion to
   [`pinData.test.ts`](./pinData.test.ts); for strict Deck schemas, also parse the
   output with the repository schema in the schema test.
4. Run `npm run fixtures:pin`, then `npm test`, and commit the factory changes with
   the generated JSON file.

## Accepted limits

- **Paste-only.** Fixtures are not imported into workflows by script or API, and
  are not published with the package (`files: ["dist"]`). Make this a task if
  workflow-level `pinData` import is wanted.
- **No Calendar fixtures.** Calendar has input types but no output entity contract.
  Add fixtures once a Calendar output type exists.
- **One independent item per file.** Ids are not cross-consistent between files
  (for example, a stack fixture's `boardId` does not match the board fixture's
  `id`). Revisit if a test needs linked fixtures.
