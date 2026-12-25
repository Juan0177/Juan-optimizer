# stellar-engine

The calculation engine behind Stellar Optimizer: the rotation simulator, energy and fight
models, team setup, and every optimizer. It has no UI. The site
([s-naveen/stellar-optimizer](https://github.com/s-naveen/stellar-optimizer)) includes this repo
as a git subtree at `engine/` and imports its packages by alias.

This file is the single place for how the repo works. Anything a contributor or agent must
know goes here. What changed goes in `CHANGELOG.md`.

## Packages

| Package | Alias | Holds |
| --- | --- | --- |
| `packages/formulas` | `@genshin-optimizer/engine/formulas` | The formula half of every character, weapon and set sheet, reactions and resonance; the conditional catalog (guide: `packages/formulas/AGENTS.md`) |
| `packages/sim` | `@genshin-optimizer/engine/sim` | Rotation text parser, simulator, reactions, ICD, character kits, weapon and set procs, templates (kit guide: `packages/sim/AGENTS.md`) |
| `packages/energy` | `@genshin-optimizer/engine/energy` | Energy recharge calculator (ERC rules), particle data, energy timeline |
| `packages/fight` | `@genshin-optimizer/engine/fight` | Stygian bosses, enemy presets, fight-time model |
| `packages/team` | `@genshin-optimizer/engine/team` | Team members and their calc data, item and rule conditionals, weapon candidates, the written rotation played on a team, rotation damage nodes |
| `packages/optimizers/team` | `@genshin-optimizer/engine/optimizers/team` | Team optimize: gear search, prefilter, runs, workers, sensitivity, result display data |
| `packages/optimizers/kqm` | `@genshin-optimizer/engine/optimizers/kqm` | KQM standard builds (`runKqm` in `kqm.ts` over its layers: `kqmRunSettings`, `kqmRunProblems`, `kqmRunSearches`, `kqmRunSettling`, `kqmRunRounds`, `kqmRunAdoption`), investment, weapon sources, build workers |
| `packages/optimizers/rotation` | `@genshin-optimizer/engine/optimizers/rotation` | Rotation search, burst scenarios, constellation rotation hints |
| `packages/optimizers/character` | `@genshin-optimizer/gi/solver` | The character build optimizer (CPU workers and WebGPU) and the KQM tier search |
| `packages/optimizers/theorycraft` | `@genshin-optimizer/gi/solver-tc` | The theorycraft substat optimizer |
| `packages/calc/wr` | `@genshin-optimizer/gi/wr` | The formula-node calculator: nodes, inputs, reactions, optimisation of node graphs |
| `packages/calc/wr-types` | `@genshin-optimizer/gi/wr-types` | Calculator input key types |
| `packages/calc/uidata` | `@genshin-optimizer/gi/uidata` | Evaluated node values with their display info |
| `packages/model/db` | `@genshin-optimizer/gi/db` | The database: characters, gear, teams, loadouts, Team optimize settings, migrations |
| `packages/model/schema` | `@genshin-optimizer/gi/schema` | zod schemas of stored data |
| `packages/model/good` | `@genshin-optimizer/gi/good` | GOOD import format and Enka showcase conversion |
| `packages/model/util` | `@genshin-optimizer/gi/util` | Artifact and character helpers (rolls, efficiency, metadata) |
| `packages/data/stats` | `@genshin-optimizer/gi/stats` | Character, weapon and set numbers from the game data (generated, committed) |
| `packages/data/consts` | `@genshin-optimizer/gi/consts` | Game keys and constants |
| `packages/data/keymap` | `@genshin-optimizer/gi/keymap` | Stat keys' names, units and variants |
| `packages/common/util` | `@genshin-optimizer/common/util` | Generic helpers |
| `packages/common/database` | `@genshin-optimizer/common/database` | Storage-backed data managers |

The packages that came from the site's `libs/` kept their Genshin Optimizer aliases
(`@genshin-optimizer/gi/*`, `@genshin-optimizer/common/*`), declared as `alias` in
`tools/allowed-deps.json`; new packages use `@genshin-optimizer/engine/<path>`. Every runtime
import of every package resolves inside the engine, apart from npm `fflate` and `zod`.

The game-data pipeline stays in the site: `gi/dm` (the datamine, with its submodules) and
`common/pipeline`. The site's `gi/dm` generator (`gen-stats`) writes `data/stats`' data
(`nx run-many -t gen-file`), which is committed here, checked against `data/stats/src/types.ts`.

## Dependency rules

1. A package imports only the packages listed for it in `tools/allowed-deps.json`, through their
   aliases (`engine`, `external`; tests may also use `testEngine` and `testExternal`). Never use
   a relative path into another package.
2. No import cycles, between packages or between files. `node tools/check.mjs` fails on both.
3. The engine never imports UI: no `react`, `@mui/*`, `@emotion/*`, `i18next`, or site UI
   libraries (`gi/ui`, `gi/page-*`, `gi/db-ui`, `common/ui`, `gi/svgicons`, `gi/i18n`,
   `gi/assets`), and not the site's sheet documents (`gi/sheets`): formula data comes from
   `formulas`. Biome blocks these. No engine module, worker included, loads a `.tsx` file.
4. Adding an npm dependency or a new allowed import needs a reason in the changelog entry.
   Prefer a small local function over a library.
5. A package's public API is the explicit export list in its `src/index.ts`. Export only what
   another package or the site uses. No `export *`.

## Code rules

- TypeScript strict, plus `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`,
  `noFallthroughCasesInSwitch` and `noImplicitOverride`. No `any`, no `@ts-ignore`; use
  `unknown` and narrow. `@ts-expect-error` only with a reason after it.
- Pure functions by default. No module-level mutable state except explicit caches, which must
  be bounded or keyed by `WeakMap`, and the worker pools, clients and worker entries, whose state
  is their workers.
- Deterministic: no `Date.now()` or `Math.random()` in calculations. Randomness goes through
  the seeded generator in `sim`.
- Workers: entry files are named `*.worker.ts` and hold only message handling. Pools and clients
  live in `*Pool.ts` or `*Client.ts`. Logic modules never import a pool, a client or a worker.
- Files stay under 800 lines. `tools/file-size-baseline.json` lists the older files that are
  still over; they may only shrink, and leave the list once they are under.
- Names: files `camelCase.ts`; kits `<CharacterKey>.ts`; types and interfaces `PascalCase`;
  constants `UPPER_SNAKE_CASE` only for fixed game values; no abbreviations a reader has to
  guess.
- No `console.log`, `info` or `debug` outside tests (env-gated report tests may print).
  `console.warn`/`error` only where an unexpected error is caught and the run carries on.
- No default exports, no enums (use `as const` objects or unions).

## Known debt

Shrink-only lists; a file leaves its list when it is fixed, and no file joins one:

- `tools/file-size-baseline.json`: files over 800 lines (empty since every file was split; it
  stays so, as a new file over 800 lines fails the check).
- Lint overrides in `biome.json`, each listing files: `noExplicitAny` (the expression library's
  dynamic nodes in calc/wr and calc/uidata, old-format data in model/db's migrations, a few util
  helpers, and tests that build malformed or old-format data on purpose) and
  `noUnusedPrivateClassMembers` (two solver files where Biome misses members read through
  destructuring).
- Module state outside caches and pools: `kqmSpace.ts`'s `problemCount` (problem ids),
  `pageTurns.ts`'s clock and `GOSolver.ts`'s shared-pool timer.

## Splitting a big function

How `gearEffects`, `elementalReactions`, `optimizeTeam`, `simulateRotation` and `runKqm` were
split, for the next one: the `let`s several parts write become fields of one state object (`live`)
or, when they are first set from functions defined later, a `{ value }` box each where they were
declared; every other `let` moves next to its only users; functions move after what they read
(only functions, and only where nothing calls them earlier, so the other statements keep their
order); then each contiguous layer becomes a factory that takes the earlier ones, created where
its code ran, so side effects stay in order; its type is inferred (`ReturnType`). Check each step
with the suites and, for the simulator, the characterization run (byte-identical). Moving only the
`let`-free statements is not enough (in `simulateRotation` they were 967 lines, one of them
assigned a parameter).

## Comments

Code explains itself through names and structure. Write a comment only for a reason the code
cannot show:
- a game rule or frame count and its source (game files, gcsim, kqmsim, KQM);
- a non-obvious performance choice;
- a trap that would otherwise come back.

Keep it to one short line. No narration of what the code does, no section banners, no
commented-out code, no change notes or dates, no TODOs (open an issue instead).
`tools/check.mjs` rejects banners, TODO, FIXME, HACK and XXX.

## Changelog

Every change adds one line at the top of `CHANGELOG.md`, in the same commit:

```
- 2026-11-30 23:10 +05:30 · pending · sim: what changed, in one sentence
```

- **Timestamp:** local time with its UTC offset.
- **Scope:** a package name, or `engine` for repo-wide changes.
- **Commit:** the line starts as `pending`. After committing, run
  `node tools/changelog.mjs stamp`. It finds the commit that added each pending line and writes
  its short id; the stamp rides along with the next commit.
- **After the subtree split:** ids recorded while the engine lived in the site refer to site
  commits. The split re-stamps them with `stamp --all`, which recomputes every id from the
  current repo's history.

## Standalone repo

The engine is developed in the site, in its `engine/` folder: a change to the engine and the UI
that uses it is one commit there. A standalone repo is made from it when one is needed (to share
the engine, or for a team of its own); until then there is none to keep in step. Its history comes
from the site's `engine/`:

```
git subtree split --prefix=engine -b engine-split     in the site
git clone -b engine-split <site> stellar-engine        once; later: git pull <site> engine-split
yarn install && node tools/changelog.mjs stamp --all   then commit the re-stamped ids
```

Changes are made in the site's `engine/` and split again. Once the engine has its own remote and its
own team, engine changes are made there instead (never in both at once), and the site takes them
with `git subtree pull --prefix=engine <remote> main`.

`package.json` pins exact versions, the ones the site runs, so both test against the same tools
and runtime packages: change a version in both together and refresh `yarn.lock`
(`yarn install --mode=update-lockfile`). A clone whose `node_modules` links to the site's hides
missing dependencies; check a real install (`yarn install --immutable`) before relying on it.

`node tools/check.mjs` fails if:
- a line is malformed or out of order;
- an id does not match the commit that added its line;
- a committed line is still `pending` (other than in the latest commit);
- source files changed without a changelog line.

## Checks

From the engine root:

```
node tools/check.mjs                       dependencies, cycles, file sizes, source rules, changelog
npx biome check .                          lint and format
npx nx run-many -t typecheck --projects='engine-*' --parallel=1
npx nx run-many -t test --projects='engine-*' --parallel=1      the fast tier
yarn test:slow                             the slow tier, before a release
```

Use Node 24 (`.nvmrc`). All of these must pass before a commit. Run test projects one at a time:
the suites are memory heavy. Cap workers with `--maxWorkers` only: `--minWorkers` with shared
modules (below) makes vitest exit while a file still runs and leaves its worker behind.

## Tests

- Where: each package's `src/tests/`, in a folder per subject (`sim`: `syntax/`, `play/`, `kits/`
  by element, `gear/` by weapon type and sets, `reactions/`, `shields/`, `frames/`, `tools/`;
  `team`: `kits/`, `gear/`, `play/`, `enemy/`), fixtures in `src/tests/fixtures/`; a unit test
  next to its file as `<name>.test.ts`. Add a case to the suite of its subject, not a new file:
  a character's behaviour goes in its element's `kits/` suite.
- Tiers, chosen by file name and `TEST_TIER` (`tools/testTier.mjs`):
  - `<name>.test.ts`, fast: every commit and CI. A test takes well under 2 s.
  - `<name>.slow.test.ts`, slow (`TEST_TIER=slow`, `yarn test:slow`): exhaustive oracles, whole
    optimizer runs, every template. Before a release. Keep a cheap slice of the same check in the
    fast tier (a few seeds, cases or teams) and put the rest here, sharing the check through a
    helper in `src/tests/` (`customRollsOracle.ts`, `playedTeams.ts`, `invariantsSuite.ts`).
  - `<name>.tool.test.ts`, tools (`TEST_TIER=tools`): reports and comparisons driven by env vars
    (`GCSIM_TEAM`, `KQM_DB`, `GEAR_OUT`, ...). Never in CI.
- Modules are shared between the files a worker runs (`isolate: false`): a test leaves no module
  state behind it. A test that mocks a module loads what it tests anew (`vi.resetModules`,
  `vi.doMock`, `await import`) and resets the modules after (see `kqmErTargets.test.ts`); a
  hoisted `vi.mock` would miss modules another file loaded first.
- Shared helpers: `sim/src/tests/kit.ts` (`play`, `names`, `elementsOf`, `hitsOf`, ...) plays a
  written rotation; use it instead of a local wrapper around `simulateRotation`.
- Every bug fix comes with a test that fails without it. Every behaviour change updates or adds
  a test.
- Damage and timing fixtures record their source (game files, gcsim, kqmsim, or a KQM sheet)
  in the test name or the fixture.
- Assert what the test's name says: the count, value or frame, not that something is above 0.
  Snapshots are not used for numbers; assert the values with an explicit tolerance.
- Restructuring simulation code: `TEST_TIER=tools GEAR_OUT=<dir> npx vitest run src/tests/tools/gearCharacterization.tool.test.ts`
  in `packages/sim` writes every hit and buff window of about 1,500 runs (six teams, each set and
  weapon the gear code names, worn by each member and as candidates). Write it before and after
  and compare the two directories: a pure restructuring leaves them byte-identical. Without
  `GEAR_OUT` the test is skipped.

## Performance

The solvers' hot loops run on compiled formula graphs inside the engine. Keep boundaries
(site to engine, package to package) at setup time, never per candidate. Changes to `sim`,
`optimizers/*` search loops, or worker messaging report before/after timings on the fixed
fixtures in the changelog line.

## Commits

One-line conventional subject: `type(scope): summary`, with the scope being the package
(`feat(sim): …`, `fix(optimizers/kqm): …`, `refactor(engine): …`). No body bullets, no trailers.

## Sources and licence

Kit frame data and mechanics follow the game files first, then gcsim and kqmsim. Parts derive
from gcsim and Genshin Optimizer. The repo is licensed AGPL-3.0, with the Genshin Optimizer
notice kept in `LICENSE-GENSHIN-OPTIMIZER`.

## Open questions in the older packages

Notes the site's libraries carried as TODO comments, kept here until someone settles them
(`packages/formulas/AGENTS.md` lists the sheets' own):

- `calc/wr/src/dynamic.ts`: It may be better to use different dynamic data and add extra nodes to workerData during optimize so that you don't need to re-constant fold artifact set nodes later. https://github.com/frzyc/genshin-optimizer/pull/781#discussion_r1138023281
- `calc/wr/src/info.ts`: `info()` is deprecated (formula.ts still uses it for input paths); remove it once they set `path` directly
- `model/db/src/Database/DataManagers/TeamCharacterDataManager.ts`: validate bonusStats
- `optimizers/character/src/GOSolver/bounds/polyUB.test.ts`: check better intervals
- `optimizers/character/src/common.ts`: the min/max bounds of a division whose divisor's range is away from 0 are unverified
- `optimizers/theorycraft/src/optimizeTc.ts`: Making sure that i + \sum { maxSubstats[xs] } >= distributedSubstats in each recursion will reduce unnecessary recursion considerably for large problems. It will also tighten the possibilities for the leaf recursion, so you don't need so many checkings. https://github.com/frzyc/genshin-optimizer/pull/781#discussion_r1138083742
