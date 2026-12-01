# Site structure plan

Status: approved 2026-12-01; phases 0, 1 and 2 done (see Progress). Follows the engine work
(`docs/engine-repo-plan.md`): the calculation engine is in `engine/`; this plan is for the rest
(the app, its pages, the shared UI, the datamine and the tools), so that where something lives
can be read from its path. Every claim below was checked against the code (import graphs,
type checks) on 2026-12-01.

## Today

| Part | Size | Problem |
|---|---|---|
| `libs/gi/page-team` | 236 files, 110,665 lines | Half the site in one library. `TeamOptimize/` is 96 source files and 36 tests in one flat folder; 33 source files over 800 lines (37 site-wide) (`RotationWriter.tsx` 4,294, `TeamInvestment.tsx` 3,710, `KqmVersionList.tsx` 3,538, `TeamOptResults.tsx` 3,460). Also the character page's tabs (`CharacterDisplay/`, 76 files), the enemy setup and the team settings |
| `libs/gi/ui` | 178 files, 32,348 lines | Mostly grouped by domain; 16 loose components at `components/`; `util/teamLink.ts` (1,137 lines) is the team-link data format, not UI; `tests/teamOpt.test.ts` (3,133 lines) tests the engine |
| Aliases | | The engine's packages still use their old site names (`gi/db` is `engine/packages/model/db`, `gi/consts` is imported by 1,226 files), so an import line doesn't show the boundary |
| Names | | `upopt` says nothing; the rest read well enough with a map |
| `tools/` | 8 folders | Cloudflare workers, data generators and release scripts side by side |
| Leftovers | | `migrations.json` (a finished Nx migration), two temporary search harnesses committed in `TeamOptimize/` (`zz*.test.ts`, "not to be committed" in their own header), `babel.config.json` (to check) |
| Type errors | 41 distinct | 34 in `CharacterDisplay/Tabs/TabOptimize`, 3 in `WeaponLevelSelect`, 3 in char-cards' `import.meta.glob`, 1 `App.scss` |
| Checks | | The engine has `engine/tools/check.mjs`; the site has none |

What holds already: no library imports a page (only the app does), and no `common/*` library
imports game code.

## Team optimize and KQM are one area, not separate features

They share most of their parts: `RotationWriter` is used by 22 files across both tabs,
`TeamOptResults` by the KQM tab, `KqmComparison`'s ranking by Team optimize's inspector,
`WeaponChooser` and the ER calculator by both. So they become one area with ordered layers, each
a folder, each importing only the ones before it:

```
libs/gi/page-team/src/
  optimize/              (was TeamOptimize)
    shared/              UI pieces of the area: ui, format, MemberAvatar, OptionTile, WeaponThumb, badges
    model/               logic and hooks, no components: the run hooks, versions, field and timeline
                         models, the rotation store and replay keys (now inside RotationWriter.tsx)
    energy/              the ER calculator
    rotation/            the writer, timeline, attack editor, timing, templates, member rotation
    charts/              constellation rotations, the KQM standard
    share/               share menu and pictures
    results/             results, sheet, member stats, damage share, KQM build view
    choosers/            weapon chooser, weapon lock, rankings, top teams
    search/              rotation compare and search, sensitivity
    kqm/                 the KQM tab
    run/                 the Team optimize tab: run dialog, settings, inspector, top builds
    versions/            KQM versions
    investment/          investments
    index.tsx            the tabs
  character/             (was CharacterDisplay) the character page's tabs
  enemy/                 (was Enemy)
  team/                  team settings, loadouts, build dropdowns (TeamSetting and the loose root files)
```

Checked on the import graph: this order has no upward import once the logic kept in component
files is in modules of its own, which phase 2 did (`RotationWriter.tsx`'s store and replay, the
attack element, the energy estimate, the template text, the search base; see Progress). The two
cycles today (`AttackEditor`/`MemberRotation`/`ResultDetails`, `KqmVersionList`/
`VersionCombosDialog`) stay inside one folder each. A third runs between the area and the
character page: Team optimize takes three pieces from `CharacterDisplay` (artifact set config and
editor, stat filter card), and the set config takes the area's UI kit (`ui`, `OptionTile`) back.
Phase 3 puts those pieces, with the `CharacterDisplay` parts they use (`SettingsCard`,
`OptimizationTargetEditorList`, `ArtifactSetEditor`), on the area's side, so the character page
imports the area and not the other way.

Separate libraries per layer would add little; one library with checked layers keeps the area
whole. If it should be its own library later, `optimize/` moves out as one (`gi/team-optimize`).

## Rules (checked by a site `tools/check.mjs`, like the engine's)

- Layers between libraries: `apps` → `page-*` → `ui`, `sheets`, `db-ui`, `theme`, `i18n`,
  `assets` → `common`, engine. Nothing imports a page.
- Inside `optimize/`, the folder order above.
- Files under 800 lines, a shrink-only baseline for today's 37 (`tools/file-size-baseline.json`).
- Components `PascalCase.tsx`, hooks `useThing.ts`, other modules `camelCase.ts`, folders
  `camelCase`; tests next to their code; no scratch tests in the tree.
- `docs/ARCHITECTURE.md` maps every app, library and tool; the check fails on one it doesn't list.

## Phases

Each step is moves (`git mv`, so `git log --follow` keeps history) and import rewrites by
codemod, checked before the next: no type errors and Biome clean (both since phase 1), all 18 suites passing, the
browser smoke's team DPS unchanged, the production build's lazy chunks the same set.

| # | Phase | What | Effort | Risk |
|---|---|---|---|---|
| 0 | Map and checks | `docs/ARCHITECTURE.md`; the site `tools/check.mjs` (library layers, the map, the size baseline) | small | none |
| 1 | Housekeeping | `migrations.json` and `babel.config.json` gone (the React plugin no longer uses Babel); the `zz*` harnesses out of the tree; the 41 old type errors fixed; the Nx boilerplate READMEs replaced by one line each. `tools/` as `workers/`, `data/`, `release/` goes with phase 3's window: the other sessions' deploy and release scripts live there | small | low |
| 2 | Logic out of components | `RotationWriter.tsx`'s helpers and hooks, `attackElement`, into model modules (no behaviour change) | small | low |
| 3 | page-team folders | `optimize/` in its layers, `character/`, `enemy/`, `team/`; the layer check on | medium | moves files other sessions edit daily |
| 4 | Shared UI | loose `gi/ui` components into their domain folders. With phase 3's window: `teamLink.ts` to the engine (`model/db`) and `tests/teamOpt.test.ts` to the engine's team optimizer tests, each split by area (both over the engine's 800 lines, and edited most days) | small | low |
| 5 | Names | `upopt` renamed for what it is (the artifact upgrade optimizer); the engine's packages imported by `engine/…` aliases instead of `gi/…` (a codemod over every import) | small, wide | touches every in-flight branch |
| 6 | Big files | the 37 files over 800 lines split, largest first, each with screenshots before and after | large, ongoing | per file |

Phases 0, 1, 2 and 4's folders can go now. Phase 3 and the alias rename in 5 touch files other sessions edit
every day: they go in one announced window, after the engine branch is on main, and the other
sessions get a script that moves their changes to the new paths. Phase 6 goes file by file, when
the session that owns that screen isn't changing it.

## Progress

- Phase 0, 2026-12-01: `docs/ARCHITECTURE.md` and `tools/check.mjs`; `yarn check` runs it and the
  engine's.
- Phase 1, 2026-12-01: the leftovers are gone (the `zz*` harnesses kept outside the repo). The 41
  type errors are fixed: page-team, gi-ui, the app and char-cards type-check clean. Most of the
  character page's came from `bulkCatTotal`'s types in the engine's `common/util`, the rest were
  untyped parameters. Biome is clean at error level: the engine branch's rewritten import blocks
  are sorted and formatted (69 files), a callback named like a hook (`useSets`) is `allowSets`,
  and the two machine-written JSON files (`seo-builds.json`, the changelog) are excluded. The Nx
  READMEs are one line each. Left for phase 3's window: the `tools/` regroup.
- Phase 2, 2026-12-01: no logic module imports a component file. `RotationWriter.tsx` (4,348
  lines) keeps the writer's components (3,254); its logic is `rotationStore.ts` (where a team's
  rotation is kept: the field keys, drafts, the stored-value hooks, hand-edit prints, the KQM
  copy, undo) and `rotationReplay.ts` (playing it: the sim team, KQM and Team optimize run
  rotations, energy, timed set effects, applying a written rotation), which imports only the
  store. Its re-exports of engine functions are gone (importers name the engine). Also out of
  components: `attackElement.ts` (from `DamageShare`), `energyEstimate.ts` (from
  `KqmEnergyCalculator`), `rotationText.ts` (from `RotationTemplates`), and `RotationSearchBase`
  into `rotationSearchSource.ts`. One type import stays, `timelineModel.ts` taking `BuffEffect`
  from `buffs.tsx`, which is in `shared/`, below `model/`.
- Phase 4, 2026-12-01: `gi/ui`'s `components/` is domain folders only: the 18 loose files went
  to `artifact/`, `team/`, `enemy/`, `weapon/`, `build/` and three new folders, `calc/` (hit and
  reaction modes, the optimization target), `sheet/` (a sheet's documents and fields) and `stat/`
  (`util.ts`, whose one export is `statPercent`, is `stat/statPercent.ts`). Each folder's
  `index.ts` exports its files, and the library's exports are unchanged. `teamLink.ts` and
  `tests/teamOpt.test.ts` wait for phase 3's window: both are edited most days and must be split
  to move into the engine, which would lose git's tracking of those edits. The three
  `CharacterDisplay` pieces stay in page-team: phase 3 settles them (see above).
