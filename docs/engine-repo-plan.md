# Stellar engine repo: extraction plan

Status: approved 2026-11-30, done 2026-12-01 on branch `refactor/teamopt-engine` (which also has `origin/main` v1.59.0 merged in). All eight stages, then every large closure split (optimizeTeam, gearEffects, elementalReactions, simulateRotation, runKqm, the KQM search kernel, TeamDataManager, Mavuika): no engine file is over 800 lines and the size baseline is empty. The split history (`git subtree split --prefix=engine`) installs on its own (`yarn install --immutable`, its own lockfile) and passes check, Biome, `nx run-many -t typecheck` and `-t test` with the site's test counts. Decided 2026-12-01: the engine stays in the site's `engine/` folder for now, where engine changes are made; the standalone repo is made from it on demand (see `engine/AGENTS.md`, Standalone repo) and no GitHub repo is created yet.
Decisions: repo `stellar-engine`, git subtree, existing aliases kept, db moves with the engine.
The engine's own rules live in `engine/AGENTS.md`; every change is logged in `engine/CHANGELOG.md`.

## Goal

All calculation code lives in its own repo, `stellar-engine`, that builds and tests on its
own. The site includes it as a git subtree at `engine/` and imports it like any library. Each
optimizer is its own module. The engine never imports site code (React, MUI, pages, gi/ui,
db-ui), and a lint rule enforces that.

## What "the engine" is

Everything below the UI. Today it is spread over 15 libraries and two UI libraries:

| Module in the new repo | Comes from today |
| --- | --- |
| `common` | `libs/common/{util,database,pipeline}` |
| `data` (game data + generators) | `libs/gi/{consts,stats,keymap,dm}` (+ GenshinData/HakushinData submodules) |
| `model` (GOOD format + database) | `libs/gi/{good,schema,util,db}` |
| `calc` (formula graph) | `libs/gi/{wr-types,wr,uidata}` |
| `formulas` | the formula half of `libs/gi/sheets` (see Stage 6) |
| `sim` (rotation simulator) | `libs/gi/ui/src/util/teamOpt/rotation` (parse, simulate, reactions, 134 kits, weapons, templates) |
| `team` (shared team setup) | teamOpt `data`, `itemConditionals`, `ruleConditionals`, `weapons`, `writtenRotation`, `rotationCalculation`, `objective`, `directStats`, `lowHpUptime`, `energyCalc*`, `energyTimeline`, `burstEnergyFrames`; `gi/ui/src/components/enemy/stygian{Bosses,Fights}.ts` |
| `optimizers/character` | `libs/gi/solver` (GOSolver, bounds, GPU kernel, workers) |
| `optimizers/theorycraft` | `libs/gi/solver-tc` |
| `optimizers/upgrade` | `libs/gi/upopt`, `page-team/.../TabUpgradeOpt/upOpt.ts`, `gi/ui/src/util/substatValue.ts` |
| `optimizers/team` (Team optimize) | teamOpt `solve`, `prefilter`, `runSolver`, `runTeam`, `runClient`, `teamOptWorker`, `sensitivity`, `display` |
| `optimizers/kqm` (KQM builds) | teamOpt `kqm*`, `investmentWorker`, `kqmReplay*`; `libs/gi/solver/src/kqm` (artifact tiers); page-team `kqmVersions`, `kqmVersionCombos`, `kqmEnergy`, `kqmOwn`, `consInvestment` |
| `optimizers/rotation` (rotation search) | teamOpt `rotationSearch*`, `rotationScenarios`, `consRotationHints`; page-team `rotationScenarioRun`, `rotationSearchFull`, `rotationSearchSource` |

These stay in the site: pages, gi/ui components and hooks, db-ui, the display half of sheets,
translations, assets, svgicons, i18n.

## Target layout and dependency rules

```
stellar-engine/                 (in the site at engine/)
  packages/
    common/  data/  model/  calc/  formulas/
    sim/  team/
    optimizers/
      character/  theorycraft/  upgrade/
      team/  kqm/  rotation/
  package.json  tsconfig.base.json  vitest.workspace.ts  biome.json
  LICENSE (AGPL-3.0)  LICENSE-GENSHIN-OPTIMIZER  NOTICE
```

Each layer imports only from the layers above it in this list:

1. `common`
2. `data`
3. `model`
4. `calc`, `sim` (`sim` needs only `data` and one `model` type)
5. `formulas`
6. `team`
7. `optimizers/*`, all of which may import `team`, `sim`, `calc`, `formulas` and the lower layers.

Optimizers mostly don't import each other. These one-way edges are allowed:

- `kqm` → `optimizers/team`: it reuses the gear search.
- `rotation` → `kqm` and `optimizers/team`: it scores rotations with them.

Biome `noRestrictedImports` rules in the engine repo enforce the layering. A test fails if any
engine file imports `react`, `@mui/*` or a site library.

The engine runs its solvers in Web Workers through `new URL('./x.ts', import.meta.url)`. Workers
and pools stay inside each optimizer, kept apart from the pure logic (Stage 5).

## Why this is more than a file move

1. **Sheets mix formulas and display.** About 480 `.tsx` sheet files each hold formulas
   (params, conditionals, damage nodes, `data`) and, in the same file, the display (JSX,
   translations, icons). The engine needs the formulas, but sheets also pull in React, MUI,
   i18n, svgicons and assets.
2. **The engine reads display metadata.** `itemConditionals.ts` and `kqm.ts` (`givesTeam`)
   read conditional paths, states and translation-key names from the sheet *display*
   documents. `itemConditionals.ts` decides when a conditional applies by regex-matching the
   translation key name (`/hitOp\.normal/`, `/afterUse\.skill/` and so on).
3. **Engine logic lives in UI libraries.** About 6k lines of pure logic are in page-team, and
   the engine imports helpers from gi/ui (below).
4. **Import cycles** tie the Team optimize, KQM and search files together (below).
5. **`gi/wr` depends on `gi/db`**, so the site's database model has to move with the engine.

## Stages

Each stage is a separate, shippable change, with the full engine test suite and the site
smoke test passing before the next one starts. Stages 1–5 happen inside this repo. After
Stage 3 the other team can already work on the engine without touching UI code.

| # | Stage | Size |
| --- | --- | --- |
| 1 | **Baseline.** Record golden outputs: the engine test suite, every sheet's formula graph serialized to JSON, the reference teams, the KQM top teams. Record perf numbers: worker bundle sizes from `vite build`, and timed Team optimize / KQM / rotation-search runs on fixed fixtures. | S |
| 2 | **Cut engine → UI imports.** `getCharDataBundle` moves out of the React hook file `hooks/useTeamData.ts`. `getBuildTc*Data` moves to `gi/wr`. `statFilterToNumNode` moves to `gi/solver` without JSX (it only needs the unit, not `resolveInfo`'s React parts). `RollSize` goes to `gi/util`. The Stygian boss data and fight model leave `components/enemy`. | S |
| 3 | **Engine modules in this repo.** Move `teamOpt` into the module folders above, each with its own `project.json`, tsconfig, vitest config and public `index.ts`. The ~200 engine tests in `gi/ui/src/tests` move next to their modules. Add the boundary lint rule. A re-runnable codemod rewrites imports so open branches can be rebased (git follows the renames). Includes a short spike: the site's nx has to discover the projects under `engine/`, and the engine has to run on its own (yarn workspaces + vitest workspace + `tsc -b`). | M |
| 4 | **Pull logic out of page-team and gi/ui** into its modules (the files listed in the table). Only React hooks and components stay in the site. | M |
| 5 | **Untangle.** Break the import cycles. Separate worker pools from logic (`kqm.ts` stops importing `kqmBuildPool`). Split the 2.5k–4k-line files by concern: `solve.ts` 3.9k, `kqm.ts` 3.6k, `rotation/simulate.ts` 3.0k, `energyCalc.ts` 2.6k. Define each module's public API instead of `export *` of 440+ names. | M–L |
| 6 | **Split sheets.** In each sheet file, the formula half (params, conditionals, nodes, `data`) moves to `formulas/`, plus a conditional catalog entry (path, states, label key, team-buff flag) that the engine reads instead of the display documents. The display half stays in the site's `gi/sheets` and imports from `formulas`. A codemod does it in batches: artifact sets → weapons → characters. Each batch must reproduce the Stage 1 golden formula graphs exactly. | L (largest) |
| 7 | **Move the lower libs** (`common`, `data` with its generators and dm submodules, `model`, `calc`, the solvers, upopt) under `engine/`. Keep their import names (below), so site code doesn't change. | M |
| 8 | **Create the repo.** `git subtree split --prefix=engine` gives `stellar-engine` with full history. Add CI (typecheck, lint, tests). The site then tracks it with `git subtree pull --prefix=engine`. | S–M |

**Import names.** Moved libraries keep their current aliases (`@genshin-optimizer/gi/wr`, and
so on): only `tsconfig.base.json` paths change, so thousands of site imports stay as they are.
New modules get `@genshin-optimizer/engine/<module>` (for example `engine/sim`,
`engine/optimizer-kqm`). Renaming everything to one scheme later is a mechanical codemod.

## Performance

- **Built from source in the site's Vite build** (subtree + tsconfig paths): same modules, same
  bundles, same worker startup. No runtime cost.
- **Not as a prebuilt npm package.** That could bundle second copies of `gi/wr` and
  `gi/sheets`: bigger downloads, and WeakMap caches keyed on sheet data (such as
  `sheetDataCache`) would stop hitting, which is slower and can give wrong results. Worker URLs
  inside prebuilt packages also need extra Vite setup.
- **No adapter layer in hot loops.** Engine–site boundaries stay at setup time. The solver loops
  work on compiled formula graphs that are entirely inside the engine.
- **Expected gain, mainly after Stage 6:** workers stop loading sheet display code (JSX, i18n,
  icons, MUI), so worker bundles get smaller and start faster.
- **Checked at every stage** against the Stage 1 numbers: worker bundle sizes and timed runs
  must stay within noise (±3%).

## Working across the two repos

- `stellar-engine` is the source of truth for `engine/`. The site updates with
  `git subtree pull --prefix=engine engine main`.
- An urgent fix made in the site goes back with `git subtree push --prefix=engine engine <branch>`
  and a PR in the engine repo.
- A new character touches both repos:
  - Engine: data generation, formulas, kit, tests.
  - Site: display sheet, translations, assets.
  - Order: engine PR first, then a site PR with the subtree pull and the display.

## Problems in the current code (fixed along the way)

1. **Import cycles.**
   - An 11-file cycle: `data` → `ruleConditionals` → `writtenRotation` → `kqm` →
     `kqmBuildPool` → `investmentWorker` → … → `data`. It also includes `solve`, `objective`,
     `kqmBuild`, `rotationCalculation` and `rotationSearchTeam`.
   - Two smaller ones: `energyCalc` ↔ `energyTimeline`, and `rotation/gearEffects` →
     `rotation/weapons/index` → `bow3` → `gearEffects`.
2. **Logic tied to threading.** `kqm.ts` imports the worker pool `kqmBuildPool`, and
   `kqmBuildPool` and `investmentWorker` import each other.
3. **The engine imports UI code.**
   - `hooks/useTeamData.ts`, a React hook file that also pulls in db-ui.
   - `components/enemy/stygianBosses.ts` and `stygianFights.ts`.
   - `statFilterToNumNode` → `resolveInfo.tsx`, which is JSX (`Translate`, `StatIcon`).
   - `substatValue` (for `RollSize`).

   All of these end up in the solver workers.
4. **Fragile conditional detection.** `itemConditionals.ts` regex-matches translation key
   names, and reads sheet documents through `as any` (`itemConditionals.ts:483-489`).
5. **Very large files:** `solve.ts` 3.9k lines, `kqm.ts` 3.6k, `rotation/simulate.ts` 3.0k,
   `energyCalc.ts` 2.6k.
6. **About 6k lines of engine logic in page-team** that can only be tested through the page
   library: `rotationScenarioRun.ts` 1.6k, `consInvestment.ts` 770, `kqmVersions.ts` 683,
   `rotationSearchSource.ts` 439, `kqmVersionCombos.ts` 425, `rotationSearchFull.ts` 407,
   `timelineModel.ts` 404, `apply.ts` 301, `kqmEnergy.ts` 161.
7. **Tests in the wrong place.** About 200 engine test files sit in `gi/ui/src/tests`, away
   from the code they test.
8. **No public API.** gi/ui re-exports the whole engine (440+ names).
9. **KQM code is split** between `libs/gi/solver/src/kqm` (artifact tiers) and the teamOpt
   `kqm*` files.

A full line-by-line review of each module happens as it moves (Stages 3–5). Its findings get
added here.

## Decisions needed

1. **Repo name, host and visibility,** for example `s-naveen/stellar-engine`, private or public.
   The license would be AGPL-3.0 plus the Genshin Optimizer notice, the same as the site (the
   kits include gcsim-derived code).
2. **Git subtree (recommended) or submodule.** A subtree keeps the site building with no extra
   steps and allows one commit that touches both repos. A submodule is stricter but adds a step
   to every clone and update.
3. **The site's database code moves to the engine repo.** This is needed because `gi/wr`
   depends on it. Untangling that is a later, optional step.
4. **Import names:** keep the existing aliases (recommended) or rename them all now.
5. **Timing.** Stages 3, 6 and 7 move many files. Open branches and peer sessions will need to
   rebase (the codemod handles imports). The uncommitted work in the main checkout is based on
   v1.50.2 and needs its owner's call first.

## Risks

- **Rebases for in-flight work.** Mitigated by the import codemod and by doing the big moves at
  quiet times.
- **Regressions from the sheet split.** Mitigated by the golden formula graphs, the 200+ engine
  tests, the reference teams, and the gcsim/KQM comparison tests.
- **nx discovering projects under `engine/`** while the engine also runs on its own. The
  Stage 3 spike checks this before anything else depends on it.
- **Heavy test runs on a 16 GB machine.** Suites run one project at a time with one worker.
