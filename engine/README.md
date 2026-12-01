# stellar-engine

The calculation engine behind [Stellar Optimizer](https://stellaroptimizer.com): the rotation
simulator, energy and fight models, the formulas of every character, weapon and artifact set,
the database model, and every optimizer (Team optimize, KQM standard builds, rotation search, the
character build optimizer and the theorycraft optimizer). It has no UI.

The site includes this repo as a git subtree at `engine/` and imports its packages by alias.

- How the repo works, its rules and its checks: [AGENTS.md](AGENTS.md)
- What changed: [CHANGELOG.md](CHANGELOG.md)

```
yarn install
node tools/check.mjs
npx biome check .
npx nx run-many -t typecheck --parallel=1
npx nx run-many -t test --parallel=1 -- --maxWorkers=1
```

Use Node 24 (`.nvmrc`).

Licensed AGPL-3.0 ([LICENSE](LICENSE)). Parts derive from Genshin Optimizer
([LICENSE-GENSHIN-OPTIMIZER](LICENSE-GENSHIN-OPTIMIZER)) and gcsim.
