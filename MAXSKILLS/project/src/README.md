# Workout app

npm-workspaces monorepo.

- `packages/core` (`@workout/core`): pure TypeScript domain logic (models, exercise library), tested with vitest.
- `server`, `app`: added in later tasks.

```
npm install
npm test
npm run typecheck
```
CI: `.github/workflows/ci.yml` (move to the repo root `.github/` to run on GitHub).
