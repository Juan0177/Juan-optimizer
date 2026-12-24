# Find the Best Teams Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Trova i team migliori / Find the best teams" dialog in Team optimize and KQM
Theorycrafting that, for an on-field main, tries teams of three companions from a character
picker and ranks the top 3 by team DPS: built characters keep their real build untouched, the
others get a KQM TC build at the roll standard chosen in a roll selector (default: the main's
useful rolls).

**Architecture:** The KQM engine learns one thing: members that keep the build of their loadout
(`KqmRunArgs.own`, marked `juanlab`, logic in one new file). Everything else is site code in
`libs/gi/page-team/src/TeamOptimize/bestTeams/`: pure helpers (useful rolls, roll choice, member
sources, rotation choice, candidates, search sizes) and one orchestrator that builds every
candidate team in `database.clone()`, runs a short KQM estimate on about 40 and a full KQM run on
the finalists. A rotation library generated from db.kqm.gg is a separate JSON loaded with the
dialog. The real database is written only by "Save as a new team".

**Tech Stack:** TypeScript strict, React 18, MUI 5, Nx, Vitest (Testing Library as in
`TeamOptimize/KqmUx.test.tsx`), yarn, Node 24.

**Spec:** `docs/superpowers/specs/2026-12-24-best-teams-design.md` (Italian; read it with this plan).

## Global Constraints

- Branch `claude/cool-carson-0vezue`; no PR unless asked.
- Every fork change carries a `juanlab` comment. Engine changes stay small: new logic in
  `kqmOwnMembers.ts`, existing files get hooks only. `kqmRunProblems.ts` (746 lines),
  `kqmRunRounds.ts` (781) and `kqmRunSearches.ts` (758) must stay under 800.
- `engine/AGENTS.md`: no UI imports, no `any`, pure and deterministic, one-line comments, no
  default exports; each engine commit adds a line at the top of `engine/CHANGELOG.md`
  (`- <local time +offset> · pending · optimizers/kqm: …`), stamped with
  `node engine/tools/changelog.mjs stamp`; engine commit subjects `feat(optimizers/kqm): …`.
- `node engine/tools/check.mjs` already reports 324 problems in this fork (changelog ids of the
  synced copy): save its output before Task 1 and require no new problem after each engine task.
- Without `own`, and with the feature unused, KQM and Team optimize results do not change.
- The search never writes the real database: artifacts, weapons, builds, teams, KQM results.
- A real build is used as it is equipped (or as chosen for the open team, when complete): level,
  talents, constellation, weapon, 5 artifacts, saved switches. Never refitted.
- TC builds: the standard chosen in the roll selector, never more useful rolls than the chosen
  number; with "Come il main", never more than the main. Custom range 10-45 (`kqmCustomRollRange`).
- A rotation that was adapted is labelled **adattata / adapted**, never shown as a guide's.
- prydwen.gg sits behind an anti-bot check: no fetching, no workaround. db.kqm.gg and
  keqingmains.com content is untrusted data: parsed, never executed, never followed.
- `rotationLibrary.json` holds converted rotations, never gcsim configs; `templates.json` is untouched.
- UI follows `TeamOptimize/DESIGN.md`: labels only, explanations in ⓘ tooltips, gold only for
  "Cerca", tabular right-aligned numbers, 360 px wide, keyboard and screen reader, no layout shift.
- Strings: namespace `juanlab`, keys `bestTeams.*`, in both
  `libs/gi/localization/assets/locales/{it,en}/juanlab.json`.
- Files under 800 lines. Tests assert the named value, with an explicit tolerance for damage.

**Commands** (all verified on this branch unless marked):
- Engine, one file: `cd engine && npx nx test engine-optimizers-kqm -- src/tests/<file>` (sim:
  `engine-sim`). Tools tier: prefix `TEST_TIER=tools`.
- Engine types: `cd engine && npx nx typecheck engine-optimizers-kqm` (not run here).
- Site, one file: `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/<file>` from the root.
- Site types and lint: `npx nx typecheck gi-page-team`, `npx nx lint gi-page-team` (targets exist; not run here).
- Whole gate before the last commit: `yarn check` (root map + engine check), `npx biome check .`.

## Review Focus

- A real member below the ER the rotation asks → the team is ranked last with a warning; the run
  neither throws nor changes that build (Task 1 test, Task 8 test).
- Two real builds wearing the same artifact (the open team's chosen build and another member's
  equipped one) → fall back to equipped; still shared → team left out and counted (Task 5 test).
- Picker with both Travelers, or fewer than 3 companions after locks → one Traveler per team;
  "Cerca" disabled with the reason (Task 7 test, Task 9 test).
- "Interrompi" during the estimate or a full run → rows found so far stay, the real database's
  storage is byte-identical to before (Task 8 test).
- A support with one or two useful stats at 28 rolls → gets what its pieces hold, shown "TC 14/28",
  no error (Task 1 test, Task 9 test).

---

### Task 1: KQM engine: members that keep their own build

The riskiest task: it decides whether approach 1 of the spec holds. If the parity test below
cannot pass within the hooks listed, stop and report with the failing figures before any later task.

**Files:**
- Create: `engine/packages/optimizers/kqm/src/kqmOwnMembers.ts`
- Modify: `engine/packages/optimizers/kqm/src/kqmTypes.ts` (`KqmRunArgs.own`, `KqmResult.own`),
  `kqm.ts` (pass `own`; warm-up order without them; a team with nothing to search goes straight to
  `finish()`), `kqmRunProblems.ts` (hooks: `characters`/`constellations`, `spaces`, `builds`,
  `keptMembers`, `gearOf`, `conditionalOverrides`, `bonusStats`, `rankedMembers`),
  `kqmRunAdoption.ts` (`finish` writes `own`), `kqmTeam.ts` (`kqmTeamOverrides` leaves `result.own`
  to their loadout), `engine/CHANGELOG.md`
- Test: `engine/packages/optimizers/kqm/src/tests/kqmOwnMembers.test.ts` (fixture: `kqmTestTeam.ts`'s `setup()`)

**Interfaces:**
- Consumes (existing, checked): `TeamDataOverrides` in `engine/packages/team/src/data.ts`: a member
  with no entry in `arts`, `weapons`, `characters` uses its loadout's artifacts, weapon and saved
  character; `ownBuild: false` (from `kqmOwnSettings`) drops every member's gear switches and bonus
  stats, so an own member's are passed back through `conditionalOverrides` and `bonusStats`;
  `teamRuleConditionals(database, teamId, attacks)` from `@genshin-optimizer/engine/team`;
  `evaluateTeamRotation(database, teamId, gender, settings)` and
  `teamOptCurrentSettings(database, teamId, teamOpt)` from `@genshin-optimizer/engine/optimizers/team`.
- Produces:
  ```ts
  // kqmTypes.ts
  interface KqmRunArgs {
    /** juanlab: members that keep the build of their loadout in `database` (level, talents,
     *  constellation, weapon, artifacts, switches, bonus stats); never searched, ranked or refitted */
    own?: readonly CharacterKey[]
  }
  interface KqmResult {
    /** juanlab: the members of `KqmRunArgs.own`; their `builds` entry only names weapon and sets */
    own?: CharacterKey[]
  }
  // kqmOwnMembers.ts
  /** An own member's weapon, set counts (2 and 4) and main stats as a KqmBuild with no rolls */
  export function kqmOwnBuild(database: ArtCharDatabase, teamId: string, characterKey: CharacterKey): KqmBuild
  /** What gives own members their loadout's switches and bonus stats under `ownBuild: false` */
  export function kqmOwnOverrides(database: ArtCharDatabase, teamId: string, own: readonly CharacterKey[],
    attacks: TeamOpt['attacks']): Pick<TeamDataOverrides, 'conditionalOverrides' | 'extraConditionals' | 'bonusStats'>
  ```
  `kqmOwnBuild` throws `` `${characterKey} has no weapon of its own to keep.` `` when the loadout has none.
  An own member: is in `keptMembers`; has no entry in `gearOf`'s `arts`/`weapons` nor in
  `characters`; `constellations[ck]` is its saved one; its ER requirement still comes from
  `filtersFor` and shows in `energyRecharge` and `after.unmet`; its sim gear is `kqmSimGear(kqmOwnBuild(…))`.

- [ ] **Step 1: Save the baseline** `node engine/tools/check.mjs > /tmp/engine-check-before.txt; cd engine && npx nx test engine-optimizers-kqm` → all pass.

- [ ] **Step 2: Write the failing tests** in `kqmOwnMembers.test.ts`. The fixture gives Ayaka and
  Shenhe five level-20 5★ artifacts each (`database.arts.new`, equipped by `location`), a weapon
  at level 80 for Shenhe, saved talents 9 while `kqm.talents` is 10, and one weapon switch set on Ayaka's team character.

```ts
it('a team of own builds gives Team optimize’s damage for the same attacks', async () => {
  const result = await optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, own: [ayaka, shenhe] })
  const expected = evaluateTeamRotation(database, teamId, 'F', teamOptCurrentSettings(database, teamId, teamOpt))!
  expect(result!.after.total / expected.total).toBeCloseTo(1, 6)
  expect(result!.own).toEqual([ayaka, shenhe])
  expect(result!.rankings).toEqual({})
})
it('an own member keeps its gear while the other gets a TC build of the standard', async () => {
  teamOpt.kqm = { ...teamOpt.kqm!, standard: { rolls: 28 } }
  const result = await optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, own: [ayaka], maxRounds: 2 })
  expect(result!.builds[ayaka]).toEqual(kqmOwnBuild(database, teamId, ayaka))
  const wanted = Object.values(kqmRollCounts(result!.builds[shenhe]!)!.wanted).reduce((a, b) => a + b, 0)
  expect(wanted).toBeLessThanOrEqual(28)
  expect(wanted).toBeGreaterThanOrEqual(10)
  expect(result!.rankings[ayaka]).toBeUndefined()
})
it('a member with one useful stat gets what its pieces hold, without an error', async () => {
  // fixture `hpOnlyTeam()`: a second member whose only attack scales with HP, `kqm.standard` { rolls: 28 }
  const { database, teamId, teamOpt, support } = hpOnlyTeam()
  const result = await optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, own: [ayaka], maxRounds: 2 })
  const wanted = Object.values(kqmRollCounts(result!.builds[support]!)!.wanted).reduce((a, b) => a + b, 0)
  expect(wanted).toBeLessThan(28)
  expect(wanted).toBeGreaterThan(0)
})
it('an own member under its ER requirement is reported, not refitted, and nothing throws', async () => {
  teamOpt.kqm = { ...teamOpt.kqm!, energyRecharge: { [ayaka]: 300, [shenhe]: 100 } }
  const result = await optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, own: [ayaka], maxRounds: 1 })
  expect(result!.energyRecharge[ayaka]!.value).toBeLessThan(300)
  expect(result!.after.unmet[ayaka]?.length).toBeGreaterThan(0)
})
it('leaves the database as it was', async () => {
  const before = JSON.stringify(database.storage.entries)
  await optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, own: [ayaka], maxRounds: 1 })
  expect(JSON.stringify(database.storage.entries)).toBe(before)
})
it('a worker’s copy of the database holds the own member’s artifacts', () => {
  const { dbIndex, entries } = databaseSnapshot(database, { teamId, artifacts: 'team', omitTeamAttacks: true })
  const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
  expect(kqmOwnBuild(copy, teamId, ayaka)).toEqual(kqmOwnBuild(database, teamId, ayaka))
})
it('without own members a run is what it was', async () => {
  expect(await run(database, teamId, teamOpt)).toEqual(await optimizeTeamKqm({ database, teamId, gender: 'F', teamOpt, maxRounds: 2, own: [] }))
})
```

- [ ] **Step 3: Run** `cd engine && npx nx test engine-optimizers-kqm -- src/tests/kqmOwnMembers.test.ts` → FAIL (`kqmOwnBuild` missing).

- [ ] **Step 4: Implement** `kqmOwnMembers.ts` and the hooks. `kqmOwnOverrides`: per own member,
  `conditionalOverrides[ck]` = KQM's `passives[ck]` under the gear keys of its team character's
  `conditional` (weapon and set keys), `extraConditionals[ck]` = `teamRuleConditionals(…)[ck]`
  for its real gear (replacing `kqmRuleConditionals`' entry), `bonusStats[ck]` = KQM's extra buffs
  plus the team character's own. In `kqmRunProblems.ts` an own member's space is its own weapon
  only and it skips the "Select at least one weapon" check; `rankedMembers` and the warm-up order
  leave own members out; in `kqm.ts`, when every member is own, the run skips to `finish()` with `rounds: 0`.

- [ ] **Step 5: Run** the new file → PASS; `cd engine && npx nx test engine-optimizers-kqm` → no
  other test changes; `npx nx typecheck engine-optimizers-kqm` → clean;
  `node engine/tools/check.mjs` vs the saved baseline → no new problem; `wc -l` of the three big files < 800.

- [ ] **Step 6: Commit** `feat(optimizers/kqm): members that keep their own build in a KQM run (juanlab)`, then stamp the changelog.

### Task 2: Search sizes from measured times

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/searchSizes.ts`, `searchSizes.test.ts`
- Create: `engine/packages/optimizers/kqm/src/tests/ownMembersTiming.tool.test.ts`

**Interfaces:**
- Consumes: Task 1's `own`; `teams` and `setup` from `engine/packages/optimizers/kqm/src/tests/playedTeams.ts`.
- Produces:
  ```ts
  export const SEARCH_BUDGET_SECONDS = 300
  export const ESTIMATE_SHARE = 0.5
  export const CANDIDATES_MAX = 40
  export const FINALISTS_MAX = 10
  export const FINALISTS_MIN = 3
  /** The run profiles of the two stages (spread into `optimizeTeamKqm`'s arguments) */
  export const ESTIMATE_RUN = { maxRounds: 1, skipRankings: true, keepWorkers: true } as const
  export const FULL_RUN = { keepWorkers: true } as const
  /** Seconds measured per run on the reference machine (Task 2's tool test), until a search measures its own */
  export const MEASURED = { estimate: number, full: number }
  export function searchSizes(estimateSeconds: number, fullSeconds: number): { candidates: number; finalists: number }
  ```
  `candidates = clamp(floor(300 × 0.5 / estimate), 12, 40)`; `finalists = clamp(floor((300 − candidates × estimate) / full), 3, 10)`.

- [ ] **Step 1: Write the timing tool test**: skipped without `BEST_TEAMS_TIMING`. For the first
  three `teams`, give members 2-4 real artifacts and run, with `own` = those members and the main
  as TC at `{ rolls: 28 }`: one `ESTIMATE_RUN` from `{}` builds, one `ESTIMATE_RUN` with `from` =
  the first one's TC builds, one `FULL_RUN`. Print per team the three wall times and the DPS of
  estimate vs full; `expect(estimateDps / fullDps).toBeGreaterThan(0.9)` (the estimate may only
  rank, so a 10% gap is its limit).
- [ ] **Step 2: Run** `cd engine && TEST_TIER=tools BEST_TEAMS_TIMING=1 npx nx test engine-optimizers-kqm -- src/tests/ownMembersTiming.tool.test.ts`
  → PASS; copy the mean estimate and full seconds into `MEASURED` and into the commit message.
  (Node runs inline, without workers: an upper bound. Task 10 measures the browser.)
- [ ] **Step 3: Write the failing tests** in `searchSizes.test.ts`:

```ts
it('fits the stages in five minutes', () => {
  expect(searchSizes(3, 15)).toEqual({ candidates: 40, finalists: 10 })
  expect(searchSizes(5, 40)).toEqual({ candidates: 30, finalists: 3 })
  expect(searchSizes(20, 70)).toEqual({ candidates: 12, finalists: 3 })
})
it('the measured sizes keep at least three finalists inside the budget when the machine allows', () => {
  const { candidates, finalists } = searchSizes(MEASURED.estimate, MEASURED.full)
  expect(finalists).toBeGreaterThanOrEqual(3)
  expect(candidates).toBeGreaterThanOrEqual(12)
})
```
- [ ] **Step 4: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/searchSizes.test.ts` → FAIL, implement, → PASS.
- [ ] **Step 5: Decide.** If `MEASURED` gives fewer than 5 finalists, set `FULL_RUN` to
  `{ keepWorkers: true, skipRankings: true }` (no weapon and set rankings, which the top 3 never
  shows), measure again and record both figures in the commit message. Do not lower rounds below the default.
- [ ] **Step 6: Commit** `feat(bestTeams): search sizes from measured KQM times`.

### Task 3: The main's useful rolls

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/usefulRolls.ts`, `usefulRolls.test.ts`

**Interfaces:**
- Consumes: `artifactBenchmarks(artifacts, scalesWith)` from
  `CharacterDisplay/Tabs/TabOverview/artifactBenchmarkRolls.ts` (its `rolls` is the sum in average
  5★ rolls); `evaluateTeamRotation`, `teamOptCurrentSettings`; `KQM_SUBSTAT_ROLLS` from `@genshin-optimizer/gi/solver`.
- Produces:
  ```ts
  export interface MainRolls {
    /** Rounded and clamped to 10-45: the number every TC build gets with "Come il main" */
    rolls: number
    /** Before clamping */
    raw: number
    clamped: boolean
    useful: SubstatKey[]
  }
  /** The substats one more roll of which raises the main's own damage in the team's rotation */
  export function usefulSubstats(database: ArtCharDatabase, teamId: string, gender: GenderKey,
    teamOpt: TeamOpt, main: CharacterKey): SubstatKey[]
  export function mainUsefulRolls(
    artifacts: Record<ArtifactSlotKey, ICachedArtifact | undefined>, useful: readonly SubstatKey[],
    /** Total ER the main has and needs, in percent; absent (no written rotation): all ER rolls count */
    recharge?: { value: number; required: number }): MainRolls
  ```
  `usefulSubstats`: one evaluation per substat with `bonusStats[main]` raised by one
  `KQM_SUBSTAT_ROLLS` value; useful when `members[main]` rises by more than 1e-9 relative.
  Energy Recharge is never in `useful`; its rolls count up to the requirement:
  `min(erRolls, max(0, (required − (value − erFromSubstats)) / erRollValue))`.

- [ ] **Step 1: Write the failing tests**:

```ts
it('sums the useful substats in average 5★ rolls', () => {
  // five pieces whose CRIT Rate, CRIT DMG, HP% and EM substats are 28 average rolls, plus 6 rolls of DEF
  expect(mainUsefulRolls(pieces, ['critRate_', 'critDMG_', 'hp_', 'eleMas'])).toMatchObject({ rolls: 28, clamped: false })
})
it('counts Energy Recharge only up to the requirement', () => {
  // 4 ER rolls on the pieces; base 100, weapon 0: value 122.04
  expect(mainUsefulRolls(withEr, useful, { value: 122.04, required: 111.02 }).raw).toBeCloseTo(28 + 2, 1)
  expect(mainUsefulRolls(withEr, useful, { value: 122.04, required: 100 }).raw).toBeCloseTo(28, 1)
  expect(mainUsefulRolls(withEr, useful).raw).toBeCloseTo(28 + 4, 1)
})
it('clamps to KQM’s range and says so', () => {
  expect(mainUsefulRolls(fewRolls, useful)).toMatchObject({ rolls: 10, clamped: true })
  expect(mainUsefulRolls(maxedRolls, [...allSubstatKeys])).toMatchObject({ rolls: 45, clamped: true })
})
it('finds what raises the main’s damage without an optimization target', () => {
  expect(usefulSubstats(database, teamId, 'F', teamOpt, 'HuTao').sort())
    .toEqual(['atk', 'atk_', 'critDMG_', 'critRate_', 'eleMas', 'hp', 'hp_'].sort())
})
```
- [ ] **Step 2: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/usefulRolls.test.ts` → FAIL.
- [ ] **Step 3: Implement** both functions as the Interfaces block states.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(bestTeams): the main’s useful rolls from its rotation`.

### Task 4: Roll choice

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/rollChoice.ts`, `rollChoice.test.ts`

**Interfaces:**
- Consumes: `MainRolls` (Task 3); `kqmStandardOf`, `kqmStandardId`, `kqmTier`, `KQM_ROLLS`,
  `KQM_FIXED_ROLLS`, `KqmStandard` from `@genshin-optimizer/gi/solver`; `allKqmStandardKeys`,
  `kqmCustomRollRange`, `KqmStandardKey` from `@genshin-optimizer/gi/consts`.
- Produces:
  ```ts
  export type RollChoice =
    | { kind: 'main' }
    | { kind: 'standard'; key: KqmStandardKey }
    | { kind: 'custom'; rolls: number }
  /** "Come il main" when the main is built; else the team's KQM standard (its named key, or Custom's number) */
  export function defaultRollChoice(main: MainRolls | undefined, teamStandard: KqmStandard): RollChoice
  /** The standard every TC build of a search is made with: an input of the search */
  export function rollChoiceStandard(choice: RollChoice, main: MainRolls | undefined): KqmStandard
  /** A standard's useful rolls: its tier's pieces summed; KQMS: 20 + 2 per useful substat of the main */
  export function standardRolls(standard: KqmStandard, usefulStats: number): number
  export function exceedsMain(choice: RollChoice, main: MainRolls | undefined): boolean
  /** What stored results were made with: differs after any change of choice or of the main's rolls */
  export const rollChoiceKey = (choice: RollChoice, main: MainRolls | undefined): string
  ```
  `rollChoiceStandard`: `main` → `kqmStandardOf({ rolls: main.rolls })`; `standard` →
  `kqmStandardOf(key)`; `custom` → `kqmStandardOf({ rolls })`. `{ kind: 'main' }` without a built
  main throws `'The main has no build of its own.'`. `rollChoiceKey` = kind + `kqmStandardId(rollChoiceStandard(…))`.

- [ ] **Step 1: Write the failing tests**:

```ts
it.each(allKqmStandardKeys)('%s is the standard KQM TC’s own entry gives', (key) => {
  expect(rollChoiceStandard({ kind: 'standard', key }, main28)).toBe(kqmStandardOf(key))
})
it('Come il main is Custom with the main’s rolls', () => {
  expect(sameKqmStandard(rollChoiceStandard({ kind: 'main' }, main28), kqmStandardOf({ rolls: 28 }))).toBe(true)
})
it('a custom number stays in 10-45', () => {
  expect(standardRolls(rollChoiceStandard({ kind: 'custom', rolls: 99 }, main28), 4)).toBe(45)
  expect(standardRolls(rollChoiceStandard({ kind: 'custom', rolls: 3 }, main28), 4)).toBe(10)
})
it('an unbuilt main starts from the team’s KQM standard and cannot choose Come il main', () => {
  expect(defaultRollChoice(undefined, 'great')).toEqual({ kind: 'standard', key: 'great' })
  expect(defaultRollChoice(undefined, kqmStandardOf({ rolls: 33 }))).toEqual({ kind: 'custom', rolls: 33 })
  expect(() => rollChoiceStandard({ kind: 'main' }, undefined)).toThrow()
  expect(defaultRollChoice(main28, 'great')).toEqual({ kind: 'main' })
})
it('warns only when the choice gives more useful rolls than the main has', () => {
  expect(exceedsMain({ kind: 'standard', key: 'top' }, main28)).toBe(true)      // 45 > 28
  expect(exceedsMain({ kind: 'standard', key: 'casual' }, main28)).toBe(false)  // 20
  expect(exceedsMain({ kind: 'custom', rolls: 28 }, main28)).toBe(false)
  expect(exceedsMain({ kind: 'main' }, main28)).toBe(false)
})
it('results made with another choice are stale', () => {
  expect(rollChoiceKey({ kind: 'main' }, main28)).not.toBe(rollChoiceKey({ kind: 'custom', rolls: 28 }, main28))
  expect(rollChoiceKey({ kind: 'main' }, main28)).not.toBe(rollChoiceKey({ kind: 'main' }, { ...main28, rolls: 30 }))
})
```
- [ ] **Step 2: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/rollChoice.test.ts` → FAIL.
- [ ] **Step 3: Implement.** No per-substat rolls (`KqmOwnRolls`) anywhere in this file.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `feat(bestTeams): the roll choice of a search’s TC builds`.

### Task 5: Member sources (real build or TC)

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/memberSource.ts`, `memberSource.test.ts`

**Interfaces:**
- Consumes: `ArtCharDatabase` (`chars`, `weapons`, `arts`, `teams.getLoadoutArtifacts`,
  `teams.getLoadoutWeapon`), `teamOptMembers` from `@genshin-optimizer/engine/team`, `kqmWeapons`,
  `kqmConstellation` from `@genshin-optimizer/engine/optimizers/kqm`, `TeamOptKqm`.
- Produces:
  ```ts
  export type MemberSource =
    | { kind: 'own'; from: 'team' | 'equipped'; weaponId: string; artifactIds: string[] }
    | { kind: 'tc'; owned: boolean; constellation: number }
  /** A character's source outside any team: own when it has a weapon and 5 artifacts equipped */
  export function memberSource(database: ArtCharDatabase, characterKey: CharacterKey,
    /** The open team: its members use the build chosen there, when it is complete */
    openTeamId?: string): MemberSource
  /** The sources of one candidate team after conflicts; undefined: two real builds share a piece or a weapon */
  export function teamSources(database: ArtCharDatabase, members: readonly CharacterKey[],
    openTeamId?: string): Partial<Record<CharacterKey, MemberSource>> | undefined
  /** KQM settings for the TC members of a team: constellations, and owned weapons as `lockedWeapons` */
  export function tcKqmSettings(database: ArtCharDatabase, sources: Partial<Record<CharacterKey, MemberSource>>,
    kqm: TeamOptKqm): Pick<TeamOptKqm, 'constellations' | 'lockedWeapons' | 'excludedWeaponMembers'>
  ```
  TC constellation: the owned one, else `kqmConstellation(key)`. Owned TC member: `lockedWeapons` =
  its owned weapons of the right type that KQM allows (`kqmWeapons`), minus weapons equipped by an
  own member of this team; none left → no lock (KQM's allowed ones). A weapon key owned in fewer
  copies than TC members that may take it goes to the first of them in team order
  (`excludedWeaponMembers` for the others).

- [ ] **Step 1: Write the failing tests**:

```ts
it('a character with a weapon and five artifacts equipped is own; with four it is TC', () => { /* kind 'own' / kind 'tc', owned: true */ })
it('a member of the open team uses the build chosen there when complete, else the equipped one', () => { /* from: 'team' then 'equipped' */ })
it('two real builds sharing a piece fall back to equipped, and the team is left out if they still share', () => {
  expect(teamSources(database, ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'], openTeamId)!.Yelan).toMatchObject({ from: 'equipped' })
  expect(teamSources(shared, ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'])).toBeUndefined()
})
it('a TC member uses its owned constellation and owned weapons, never one an own member holds', () => {
  const s = tcKqmSettings(database, sources, kqm)
  expect(s.constellations!.Zhongli).toBe(2)
  expect(s.lockedWeapons!.Zhongli!.map((w) => w.key)).toEqual(['BlackTassel'])   // Staff of Homa is on Hu Tao
})
it('one owned copy goes to one TC member only', () => {
  expect(tcKqmSettings(database, twoSwordTc, kqm).excludedWeaponMembers).toEqual({ FavoniusSword: ['Kaeya'] })
})
it('an unowned character is TC at the KQM constellation with KQM’s weapons', () => {
  expect(memberSource(database, 'Furina')).toEqual({ kind: 'tc', owned: false, constellation: kqmConstellation('Furina') })
})
```
- [ ] **Step 2: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/memberSource.test.ts` → FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit** `feat(bestTeams): who brings a real build and who gets a TC build`.

### Task 6: Rotation library from db.kqm.gg

**Files:**
- Create: `tools/rotation-library/fetch.mjs` (downloads only), `tools/rotation-library/README.md`
- Create: `engine/packages/sim/src/tests/templateChecks.ts` (the checks of
  `tests/play/templates.test.ts`, moved so both use them), `engine/packages/sim/src/tests/tools/rotationLibrary.tool.test.ts`
- Modify: `engine/packages/sim/src/tests/play/templates.test.ts` (calls `templateProblems`), `docs/ARCHITECTURE.md` (Tools table row), `engine/CHANGELOG.md`
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/rotationLibrary.json`, `rotationLibrary.ts`, `rotationLibrary.test.ts`

**Interfaces:**
- Consumes: `gcsimRotation(text, members): GcsimConversion` (`rotation`, `opener`, `notes`),
  `gcsimCharacterName(key, gender)`, `parseRotation`, `simulateRotation` from `engine/packages/sim/src`;
  the API `GET https://db.kqm.gg/api/db?q=<urlencoded {"query":{},"limit":100,"skip":n}>` →
  `{ data: [{ _id, config, submitter, summary: { char_names, sim_duration: { mean }, mean_dps_per_target, target_count } }] }`;
  `gcsimLinkOf` from `TeamOptimize/gcsimLink.ts` (accepts `https://db.kqm.gg/db/<_id>`).
- Produces:
  ```ts
  // templateChecks.ts
  /** Why a rotation may not be listed: parser warnings, unsupported parts, simulator warnings, waits of 60 frames or more; [] when it plays clean */
  export function templateProblems(t: Pick<RotationTemplate, 'members' | 'text' | 'opener' | 'checked'>): { problems: string[]; seconds: number }
  // rotationLibrary.ts
  export interface LibraryRotation {
    members: CharacterKey[]; main: CharacterKey; text: string; opener?: string; seconds: number
    /** The constellations its script was written at */
    constellations: Partial<Record<CharacterKey, number>>
    /** The source's own DPS per target, for the first screening only */
    dps: number
    source: { name: 'KQM database'; url: string; author: string }
  }
  export type RotationLibrary = Record<string, Record<string, LibraryRotation[]>>  // main → members id → up to 3
  export const loadRotationLibrary: () => Promise<RotationLibrary>               // dynamic import of the JSON
  /** The best entry for exactly these members that needs no constellation above theirs */
  export function libraryRotation(library: RotationLibrary, main: CharacterKey, members: readonly CharacterKey[],
    constellations: Partial<Record<CharacterKey, number>>): LibraryRotation | undefined
  ```
  The members id is the members sorted and joined with `|` (every key in it, as `templates.json`'s
  ids, so the released build's key filter drops beta entries). `main` is the member with the most
  actions in the converted text. Up to 3 entries per team, at distinct constellation sets, highest `dps` first.

- [ ] **Step 1: Move the checks.** Extract `templateProblems` from `templates.test.ts`; the test
  becomes `expect(templateProblems(t).problems).toEqual([])` plus its length check. Run
  `cd engine && npx nx test engine-sim -- src/tests/play/templates.test.ts` → PASS as before.
- [ ] **Step 2: Write `fetch.mjs`**: `node tools/rotation-library/fetch.mjs <outDir>` pages the API
  100 at a time with a 1 s pause and a generic `User-Agent`, writes `page-<n>.json` unchanged into
  `<outDir>` (outside the repo), stops at an empty page. No conversion, no evaluation of content.
- [ ] **Step 3: Write the tool test** (skipped without `ROTATION_LIBRARY_IN`): reads the pages
  with `JSON.parse`; keeps entries with 4 `char_names` all mapped to a `CharacterKey` (inverse of
  `gcsimCharacterName`), `target_count === 1`, an `_id` matching `/^[A-Za-z0-9_-]{6,40}$/`;
  constellations from the config's `cons=<n>` of each character line; converts with
  `gcsimRotation`; keeps it only when `notes` is empty and `templateProblems` is empty at those
  constellations; writes `ROTATION_LIBRARY_OUT` sorted by main, id, dps. Prints kept, dropped by
  reason, teams and mains covered. Strings taken from the source (`submitter`) are cut to 40
  characters of letters, digits, space, `_.-`.
- [ ] **Step 4: Generate.** `node tools/rotation-library/fetch.mjs /tmp/kqmdb` then
  `cd engine && TEST_TIER=tools ROTATION_LIBRARY_IN=/tmp/kqmdb ROTATION_LIBRARY_OUT=$PWD/../libs/gi/page-team/src/TeamOptimize/bestTeams/rotationLibrary.json npx nx test engine-sim -- src/tests/tools/rotationLibrary.tool.test.ts`.
  Expected: a few hundred teams or more kept; the file under 2 MB. Record the counts in the commit message.
- [ ] **Step 5: Write the failing tests** in `rotationLibrary.test.ts`:

```ts
it('every entry is a converted rotation with its source, never a config', async () => {
  const library = await loadRotationLibrary()
  for (const [main, teams] of Object.entries(library))
    for (const [id, list] of Object.entries(teams)) {
      expect(list.length).toBeGreaterThan(0); expect(list.length).toBeLessThanOrEqual(3)
      for (const r of list) {
        expect(r.main).toBe(main); expect([...r.members].sort().join('|')).toBe(id)
        expect(r.text).not.toMatch(/add weapon|char lvl|active |options /)
        expect(gcsimLinkOf(r.source.url)?.site).toBe('kqmdb')
        expect(r.source.author).toMatch(/^[\w .-]{0,40}$/)
      }
    }
})
it('gives the best entry whose constellations the members have', () => {
  expect(libraryRotation(fixture, 'HuTao', team, { HuTao: 0 })!.constellations.HuTao).toBe(0)
  expect(libraryRotation(fixture, 'HuTao', team, { HuTao: 1 })!.dps).toBe(90000)  // the C1 entry, higher
  expect(libraryRotation(fixture, 'HuTao', otherTeam, {})).toBeUndefined()
})
```
  A slow-tier test `rotationLibrary.slow.test.ts` replays every entry through `parseRotation` with no warnings.
- [ ] **Step 6: Implement** `rotationLibrary.ts`; run the fast test → PASS. Beta content: the
  ids name every member (asserted above), which is what the released build's key filter reads for
  `templates.json`; if a released build is ever made from this fork, run
  `tools/site/beta-leak-scan.mjs` on it before publishing.
- [ ] **Step 7: README.** `tools/rotation-library/README.md`: the two commands; keqingmains.com
  guides are read by hand for the mains the library lacks and to correct `supportPart` actions;
  Prydwen only from text the user pastes; nothing from either is fetched by the tool.
- [ ] **Step 8: Commit** `feat(bestTeams): rotation library generated from the KQM database`; stamp the engine changelog.

### Task 7: Rotation choice and candidates

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/rotationFor.ts`, `candidates.ts`, `rotationFor.test.ts`, `candidates.test.ts`

**Interfaces:**
- Consumes: `writtenRotationOf(database, rid)`, `kqmRotationId(teamId)` (`rotationStore.ts`);
  `templatesForTeam(members)`, `supportPart`, `mainPart` (`@genshin-optimizer/engine/sim`);
  `swapsForCombo(rootMembers, comboMembers, mainDps)`, `generatePoolCombinations(pool, locked, size, rootMembers)`
  (`kqmVersionCombos.ts`); `versionRotation(database, teamId, swaps, names, partOverrides)`
  (`kqmVersions.ts`); `libraryRotation`, `RotationLibrary` (Task 6); `teamSources` (Task 5).
- Produces:
  ```ts
  export interface ChosenRotation {
    text: string; opener: string
    kind: 'written' | 'template' | 'library' | 'adapted'
    /** Where it comes from; adapted: the team it was adapted from */
    source?: { name: string; url?: string; author?: string }
    adaptedFrom?: CharacterKey[]
  }
  export function rotationFor(args: { database: ArtCharDatabase; openTeamId: string; main: CharacterKey
    members: readonly CharacterKey[]; constellations: Partial<Record<CharacterKey, number>>
    library: RotationLibrary; names: { i18n: i18n; gender: GenderKey } }): ChosenRotation | undefined
  export interface Candidate { members: CharacterKey[]; rotation: ChosenRotation; score: number }
  export function candidateTeams(args: { database: ArtCharDatabase; openTeamId: string; main: CharacterKey
    pool: readonly CharacterKey[]; locked: readonly CharacterKey[]; library: RotationLibrary
    names: { i18n: i18n; gender: GenderKey }; limit: number }):
    { candidates: Candidate[]; possible: number; ready: number; noRotation: number; conflicts: number }
  ```
  `rotationFor`, in order: (1) the open team's written KQM rotation when `members` are its members;
  (2) a built-in template whose members are exactly these and whose `characterKey` is `main`, else
  `libraryRotation`; (3) the nearest team with the same main that has (1) or (2), fewest swaps
  first, its companions' actions replaced through `swapsForCombo` and `supportPart`, `kind: 'adapted'`;
  (4) `undefined`. `members[0]` is always `main`.
  Score = `1000·[kind ≠ adapted] + 400·min(1, libraryDps / bestLibraryDpsOfMain) + 100·(companions that recur with this main in templates and library, of 3) + 50·[an elemental resonance]`.
  `candidates` = the `limit` best by score, with `max(4, limit / 5)` places kept for the best
  adapted ones when there are any; teams with two Travelers never appear.

- [ ] **Step 1: Write the failing tests**:

```ts
it('prefers the written rotation, then a ready one, then adapts and says so', () => {
  expect(rotationFor({ ...base, members: openMembers })!.kind).toBe('written')
  expect(rotationFor({ ...base, members: libraryTeam })!).toMatchObject({ kind: 'library', source: { name: 'KQM database' } })
  const adapted = rotationFor({ ...base, members: ['HuTao', 'Yelan', 'Xingqiu', 'Layla'] })!
  expect(adapted.kind).toBe('adapted'); expect(adapted.adaptedFrom).toEqual(libraryTeam)
  expect(adapted.text).toContain('Layla'); expect(adapted.text).not.toContain('Zhongli')
  expect(adapted.source?.url).toBeUndefined()
})
it('a main with nothing to adapt from has no rotation', () => {
  expect(rotationFor({ ...base, main: 'Dori', members: ['Dori', 'Yelan', 'Xingqiu', 'Layla'], openTeamId: emptyTeamId })).toBeUndefined()
})
it('lists every trio with the locked ones, one Traveler at most, the main first', () => {
  const out = candidateTeams({ ...base, pool: eightWithBothTravelers, locked: ['Xingqiu'], limit: 40 })
  expect(out.possible).toBe(20)  // 8 companions, Xingqiu locked: C(7,2) = 21, minus the pair of Travelers
  expect(out.candidates.every((c) => c.members[0] === 'HuTao' && c.members.includes('Xingqiu'))).toBe(true)
  expect(out.candidates.some((c) => c.members.includes('TravelerAnemo') && c.members.includes('TravelerGeo'))).toBe(false)
})
it('keeps places for adapted teams and counts what it leaves out', () => {
  const out = candidateTeams({ ...base, pool: thirty, locked: [], limit: 40 })
  expect(out.candidates).toHaveLength(40)
  expect(out.candidates.filter((c) => c.rotation.kind === 'adapted').length).toBeGreaterThanOrEqual(8)
  expect(out.ready + out.noRotation).toBeLessThanOrEqual(out.possible)
})
it('fewer than three companions gives nothing', () => {
  expect(candidateTeams({ ...base, pool: ['Yelan', 'Xingqiu'], locked: [], limit: 40 }).candidates).toEqual([])
})
```
- [ ] **Step 2: Run** both files → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(bestTeams): a rotation for each candidate team and the first screening`.

### Task 8: The search

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/search.ts`, `search.test.ts`, `search.slow.test.ts`

**Interfaces:**
- Consumes: `optimizeTeamKqm`, `kqmBuildWorkers`, `KqmResult`, `KqmBuild`, `kqmRollCounts` from
  `@genshin-optimizer/engine/optimizers/kqm` (with Task 1's `own`); `database.clone()`;
  `createRotationTeam(database, members, { name, text, opener, i18n, gender })` (`rotationTeam.ts`);
  `kqmBackgroundReplayOf(database, gender, i18n, teamId, teamOpt, undefined, true)` (`useKqmRun.ts`);
  `kqmStandardId`; Tasks 2, 4, 5, 7.
- Produces:
  ```ts
  export interface BestTeamRow {
    members: CharacterKey[]
    dps: number
    /** Its damage per rotation and the rotation's seconds */
    total: number; seconds: number
    stage: 'estimate' | 'full'
    rotation: ChosenRotation
    /** Per member: a real build, or a TC build with the useful rolls it holds of those asked */
    sources: Partial<Record<CharacterKey, { kind: 'own' } | { kind: 'tc'; rolls: number; asked: number }>>
    /** Members under the ER the rotation asks (real builds are not changed): ranked after every team without */
    erShort: CharacterKey[]
    result: KqmResult
  }
  export interface BestTeamsProgress { stage: 'estimate' | 'full'; done: number; total: number
    members?: CharacterKey[]; rows: BestTeamRow[] }
  export interface BestTeamsOutcome { rows: BestTeamRow[]; tried: number; left: { noRotation: number; conflicts: number; failed: number }
    interrupted: boolean; rollKey: string }
  export function findBestTeams(args: { database: ArtCharDatabase; openTeamId: string; kqmTab: boolean
    main: CharacterKey; pool: readonly CharacterKey[]; locked: readonly CharacterKey[]
    /** Chosen in the roll selector; never derived here */
    standard: KqmStandard; rollKey: string
    library: RotationLibrary; gender: GenderKey; i18n: i18n
    onProgress?: (p: BestTeamsProgress) => void; isCancelled?: () => boolean
    /** Tests: the KQM run to call instead of `optimizeTeamKqm` */
    run?: typeof optimizeTeamKqm }): Promise<BestTeamsOutcome>
  /** A shared TC build's key: it never crosses standards or constellations */
  export const tcCacheKey = (characterKey: CharacterKey, standard: KqmStandard, constellation: number): string
  ```
  Per candidate, in the clone: `createRotationTeam`, then the team's `teamOpt.kqm` = the open
  team's KQM settings with `standard`, no `memberStandards`, `energySource: 'calculator'` with the
  calculator synced to this team (a manual ER table belongs to the open team), `tcKqmSettings`,
  and the enemy of the open tab (`kqmTab` ? KQM's : the team's). `own` = the members whose source
  is `own`. Estimate: `{ ...ESTIMATE_RUN, from: cached TC builds of this team's TC members }`;
  each result's TC builds go to the cache under `tcCacheKey`. Finalists: best `dps` among rows
  without `erShort` first; `FULL_RUN` on each; sizes from `searchSizes`, re-evaluated with the
  times this search measured after its first 3 estimates and its first full run. An unbuilt main is
  a TC member like the others. Rows order: without `erShort` by `dps`, then the rest by `dps`.
  A run that throws counts in `left.failed` and the search goes on. Cancelled: returns the rows
  found (`interrupted: true`). `dps = result.after.total / seconds`.

- [ ] **Step 1: Write the failing tests** in `search.test.ts` with an injected `run` that returns
  a canned `KqmResult` per team (DPS from a table, TC builds with a `layout` of the asked rolls):

```ts
it('ranks the full runs and keeps teams short of ER last', async () => {
  const out = await findBestTeams({ ...args, run })
  expect(out.rows.slice(0, 3).map((r) => r.members.join())).toEqual([teamA, teamB, teamC])
  expect(out.rows.slice(0, 3).every((r) => r.stage === 'full')).toBe(true)
  expect(out.rows.at(-1)!.erShort).toEqual(['Xingqiu'])
})
it('passes real members as own and the chosen standard to every TC member', async () => {
  await findBestTeams({ ...args, standard: kqmStandardOf({ rolls: 28 }), run })
  for (const call of run.mock.calls.map(([a]) => a)) {
    expect(call.own).toEqual(expect.arrayContaining(['HuTao']))
    expect(kqmStandardId(kqmStandardOf(call.teamOpt.kqm!.standard))).toBe(kqmStandardId(kqmStandardOf({ rolls: 28 })))
    expect(call.teamOpt.kqm!.memberStandards).toBeUndefined()
    expect(call.database).not.toBe(args.database)
  }
})
it('shares TC builds between teams only at the same standard and constellation', async () => {
  expect(tcCacheKey('Zhongli', kqmStandardOf({ rolls: 28 }), 0)).not.toBe(tcCacheKey('Zhongli', 'great', 0))
  expect(tcCacheKey('Zhongli', 'great', 0)).not.toBe(tcCacheKey('Zhongli', 'great', 2))
  await findBestTeams({ ...args, standard: 'great', run })
  const second = run.mock.calls[1][0]
  expect(second.from!.Zhongli!.standard).toBe('great')
})
it('shows the rolls a TC build really holds', async () => {
  expect((await findBestTeams({ ...args, run })).rows[0].sources.Zhongli).toEqual({ kind: 'tc', rolls: 14, asked: 28 })
})
it('an unbuilt main is a TC member at the chosen standard', async () => {
  await findBestTeams({ ...args, main: 'Furina', standard: 'good', run })
  expect(run.mock.calls[0][0].own).not.toContain('Furina')
})
it('interrupted, it returns what it found and leaves the database untouched', async () => {
  const before = JSON.stringify(args.database.storage.entries)
  let n = 0
  const out = await findBestTeams({ ...args, run, isCancelled: () => ++n > 20 })
  expect(out.interrupted).toBe(true); expect(out.rows.length).toBeGreaterThan(0)
  expect(JSON.stringify(args.database.storage.entries)).toBe(before)
})
it('a run that fails is counted and the others go on; fewer than three teams is not an error', async () => {
  const out = await findBestTeams({ ...twoTeams, run: failsOnFirst })
  expect(out.left.failed).toBe(1); expect(out.rows).toHaveLength(1)
})
```
- [ ] **Step 2: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/search.test.ts` → FAIL.
- [ ] **Step 3: Implement `findBestTeams`.** Runs are sequential (KQM's worker pool is one);
  `await nextPaint()` between teams; replay players are closed in `finally`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Parity on a played rotation** in `search.slow.test.ts` (real `optimizeTeamKqm`,
  inline): a 4-member fixture, all real builds, a written rotation; expected = Team optimize's
  evaluation of the same team after `applySavedRotationAsync(database, teamId, { kqm: false, i18n, gender })`.

```ts
it('a team of real builds scores what Team optimize shows for the same rotation, enemy and switches', async () => {
  const [row] = (await findBestTeams({ ...realTeam, pool: three, locked: three })).rows
  const expected = evaluateTeamRotation(db, teamId, 'F', teamOptCurrentSettings(db, teamId, db.teams.get(teamId)!.teamOpt!))!
  expect(row.total / expected.total).toBeCloseTo(1, 3)
  expect(row.seconds).toBeCloseTo(db.teams.get(teamId)!.teamOpt!.rotationTime!, 1)
})
```
  Run `TEST_TIER=slow npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/search.slow.test.ts`
  → PASS. If it differs by more than 0.1%, list which of rotation length, attack counts, switches
  or enemy differs between KQM's replay and Team optimize's, fix it in `kqmOwnMembers.ts` or in the
  candidate's settings, and say so in the commit; do not loosen the tolerance.
- [ ] **Step 6: Commit** `feat(bestTeams): the search, an estimate of every candidate and a full run of the finalists`.

### Task 9: Dialog, pickers and results

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/BestTeamsDialog.tsx`, `CharacterPicker.tsx`,
  `RollsSelect.tsx`, `BestTeamsResults.tsx`, `prefs.ts`, `BestTeamsDialog.test.tsx`
- Modify: `libs/gi/page-team/src/TeamOptimize/KqmStandard.tsx` (export `standardItems` as
  `kqmStandardMenuItems(t, { custom }: { custom: boolean })`, behaviour unchanged for its callers),
  `libs/gi/localization/assets/locales/{it,en}/juanlab.json` (`bestTeams.*`)

**Interfaces:**
- Consumes: `kqmStandardName`, `kqmStandardDetail` (`KqmStandard.tsx`); `Panel`, `FieldLabel`,
  `EmptyLine`, `giCtaSx`, `numSx`, `type` (`ui.tsx`); `ProgressBeam`, `AnimatedNumber`
  (`motion.tsx`); `comboMainMember(database, rootId, names)`; `readStored`/`writeStored`
  (`rotationStore.ts`, browser storage for keys that are not rotation fields); Tasks 3-8.
- Produces:
  ```ts
  export function BestTeamsDialog(props: { open: boolean; onClose: () => void; teamId: string; kqm: boolean }): JSX.Element
  // prefs.ts — browser storage, key `juanlabBestTeams`
  export interface BestTeamsPrefs { pool?: CharacterKey[]; ignored: CharacterKey[]; locked: CharacterKey[]; roll?: RollChoice }
  export function readPrefs(): BestTeamsPrefs
  export function writePrefs(prefs: BestTeamsPrefs): void
  ```
  Copy (it / en), exact:
  | key | it | en |
  |---|---|---|
  | `title` | Trova i team migliori | Find the best teams |
  | `onField` | In campo | On field |
  | `mainRolls` | {{n}} roll utili (build equipaggiata) | {{n}} useful rolls (equipped build) |
  | `mainRollsClamped` | {{n}} roll utili (limite KQM, ne ha {{raw}}) | {{n}} useful rolls (KQM's limit, it has {{raw}}) |
  | `mainUnbuilt` | senza build: TC build | no build: TC build |
  | `tcRolls` | Roll delle TC build | TC build rolls |
  | `likeMain` | Come il main ({{n}}) | Same as the main ({{n}}) |
  | `custom` | Personalizzato | Custom |
  | `customRolls` | Roll utili (10-45) | Useful rolls (10-45) |
  | `exceeds` | Più roll del main: il confronto favorisce le TC build | More rolls than the main: the comparison favours TC builds |
  | `pool` | Personaggi da considerare | Characters to consider |
  | `mine` / `all` / `none` | Miei / Tutti / Nessuno | Mine / All / None |
  | `lock` | Sempre nel team | Always in the team |
  | `build` / `tc` | build / TC | build / TC |
  | `ready` | Rotazione pronta per {{n}} dei team possibili | Rotation ready for {{n}} of the possible teams |
  | `needThree` | Servono almeno 3 compagni | At least 3 companions are needed |
  | `search` / `cancel` / `stop` | Cerca / Annulla / Interrompi | Search / Cancel / Stop |
  | `readyRotation` | rotazione pronta | ready rotation |
  | `adapted` | rotazione adattata | adapted rotation |
  | `adaptedTip` | Adattata dal team {{team}}: le azioni dei compagni sono sostituite | Adapted from the team {{team}}: the companions' actions are replaced |
  | `tcOf` | TC {{rolls}}/{{asked}} | TC {{rolls}}/{{asked}} |
  | `erShort` | {{name}} non raggiunge la Ricarica richiesta | {{name}} is below the Energy Recharge needed |
  | `stale` | Da ricalcolare | Recalculate |
  | `bestOfTried` | I migliori fra i {{n}} team provati | The best of the {{n}} teams tried |
  | `fewer` | Solo {{n}} team validi: {{noRotation}} senza rotazione, {{conflicts}} con pezzi in comune, {{failed}} non calcolati | Only {{n}} valid teams: {{noRotation}} with no rotation, {{conflicts}} sharing pieces, {{failed}} not calculated |
  | `current` | Team attuale | Current team |
  | `details` / `save` | Dettagli / Salva come nuovo team | Details / Save as a new team |
  The roll selector lists "Come il main (n)" (absent when the main is unbuilt), then
  `kqmStandardMenuItems(t, { custom: false })` (KQM TC's own names and details), then
  "Personalizzato" with a number field. The picker has a search field, an element filter and the
  Miei / Tutti / Nessuno buttons; a tile toggles consider / ignore, its lock button "Sempre nel
  team". "Dettagli" unfolds a row in place: per member the weapon, sets, main stats and ER needed
  against reached, then the rotation's text with its source link (none for an adapted one). Phones (`hardwareConcurrency ≤ 4` or width < 600) show the
  same dialog full screen; sizes shrink through `searchSizes`, not the wait.

- [ ] **Step 1: Write the failing tests** (`BestTeamsDialog.test.tsx`, `findBestTeams` mocked with `vi.doMock`):

```tsx
it('preselects the main of the written rotation and shows its useful rolls', async () => {
  expect(await screen.findByText('28 useful rolls (equipped build)')).toBeTruthy()
})
it('the roll selector lists Same as the main, KQM TC’s standards by their own names, and Custom', async () => {
  await user.click(screen.getByLabelText('TC build rolls'))
  const options = screen.getAllByRole('option')
  expect(options).toHaveLength(allKqmStandardKeys.length + 2)
  expect(options[0].textContent).toBe('Same as the main (28)')
  allKqmStandardKeys.forEach((k, i) =>
    expect(options[i + 1].textContent).toBe(kqmStandardName(t, k) + kqmStandardDetail(t, k)))
  expect(options.at(-1)!.textContent).toBe('Custom')
})
it('warns when the choice exceeds the main and hands the search that standard', async () => {
  await choose('Top'); expect(screen.getByText(/More rolls than the main/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Search' }))
  expect(findBestTeams.mock.calls[0][0].standard).toBe('top')
})
it('an unbuilt main has no Same as the main and starts from the team’s KQM standard', async () => { /* default option = team's 'great' */ })
it('owned characters are on at opening; All adds the others; the choice is kept in the browser', async () => { /* readPrefs() after toggles */ })
it('locks up to three companions and never both Travelers in one team', async () => { /* 4th lock button disabled */ })
it('Search is disabled with the reason when fewer than three companions are on', async () => {
  expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled(); expect(screen.getByText('At least 3 companions are needed')).toBeTruthy()
})
it('shows three rows with the gap to the first, the sources and the adapted label', async () => {
  expect(within(rows[1]).getByText('−2.7%')).toBeTruthy(); expect(within(rows[2]).getByText('adapted rotation')).toBeTruthy()
  expect(within(rows[0]).getByText('TC 14/28')).toBeTruthy()
})
it('changing the roll choice after a search marks the results to recalculate', async () => {
  await choose('Good'); expect(screen.getByText('Recalculate')).toBeTruthy()
})
it('Stop keeps the rows found', async () => { /* progress with 2 rows, click Stop, 2 rows remain */ })
it('marks the open team’s row and says how many teams were tried', async () => {
  expect(within(rows[1]).getByText('Current team')).toBeTruthy(); expect(screen.getByText('The best of the 37 teams tried')).toBeTruthy()
})
it('an adapted row’s details show no source link', async () => { /* open Details on rows[2]: no link role inside */ })
it('has no axe violations and every control has a name', async () => { expect(await axe(container)).toHaveNoViolations() })
```
  (Use the a11y helper the other `TeamOptimize` tests use; if none runs axe, assert roles and names instead.)
- [ ] **Step 2: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/BestTeamsDialog.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** The dialog opens at once; the library and the character grid load
  after the first frame (Suspense + skeleton rows of fixed height). The current team's row gets the
  `current` label. Progress: `ProgressBeam`, the team being tried, the provisional rows.
- [ ] **Step 4: Run** → PASS; `npx nx typecheck gi-page-team` → clean.
- [ ] **Step 5: Commit** `feat(bestTeams): the dialog, the character picker, the roll selector and the top 3`.

### Task 10: Buttons in both tabs, saving, docs

**Files:**
- Create: `libs/gi/page-team/src/TeamOptimize/bestTeams/saveTeam.ts`, `saveTeam.test.ts`, `BestTeamsButton.tsx`
- Modify: `libs/gi/page-team/src/TeamOptimize/index.tsx`, `KqmMode.tsx` (one `<BestTeamsButton teamId kqm />`
  each, next to the tab's run controls, with a `juanlab` comment), `README.md` ("Modifiche proprie"),
  `libs/gi/localization/assets/locales/{it,en}/juanlab.json` (`changelog`, kind `juanlab`, today's entry)

**Interfaces:**
- Consumes: `BestTeamRow` (Task 8); `createRotationTeam`; `kqmBuildTc(characterKey, build, { constellation, talent, name })`
  (`kqmBuildTc.ts`); `database.buildTcs.new(buildTc)`; `database.teams.set`; `kqmTalentLevel`.
- Produces:
  ```ts
  /** A new team in the real database: real members on their build, TC members on a new TC build, the rotation on both tabs. Returns its id */
  export async function saveBestTeam(database: ArtCharDatabase, row: BestTeamRow,
    opts: { name: string; i18n: i18n; gender: GenderKey; openTeamId: string }): Promise<string>
  export function BestTeamsButton(props: { teamId: string; kqm: boolean }): JSX.Element
  ```
  Real members: `buildType: 'equipped'`, or the open team's chosen build (`buildType`/`buildId`
  copied) when the row used it. TC members: `buildType: 'tc'` with a TC build named
  `"<team name> (TC <rolls>)"`. The new team's `teamOpt.kqm.standard` is the row's standard. It is
  a team of its own, never a KQM version. Nothing else in the database changes.

- [ ] **Step 1: Write the failing tests** (`saveTeam.test.ts`):

```ts
it('saves a new team with real builds, TC builds and the rotation on both tabs', async () => {
  const teams = database.teams.keys.length, tcs = database.buildTcs.keys.length
  const id = await saveBestTeam(database, row, opts)
  expect(database.teams.keys.length).toBe(teams + 1); expect(database.buildTcs.keys.length).toBe(tcs + 1)
  const data = database.teams.get(id)!.loadoutData
  expect(data.map((d) => d!.buildType)).toEqual(['equipped', 'equipped', 'equipped', 'tc'])
  for (const rid of [id, kqmRotationId(id)]) expect(writtenRotationOf(database, rid).text).toBe(row.rotation.text)
  expect(versionRoot(database, id)).toBe(id)
})
it('touches no artifact, weapon, build or other team', async () => {
  const before = snapshotWithout(database, [])            // storage entries
  const id = await saveBestTeam(database, row, opts)
  expect(snapshotWithout(database, newKeysOf(id))).toEqual(before)
})
it('the saved team’s Team optimize damage is the row’s', async () => {
  const id = await saveBestTeam(database, realRow, opts)
  const now = evaluateTeamRotation(database, id, 'F', teamOptCurrentSettings(database, id, database.teams.get(id)!.teamOpt!))!
  expect(now.total / realRow.total).toBeCloseTo(1, 3)
})
```
- [ ] **Step 2: Run** `npx vitest run libs/gi/page-team/src/TeamOptimize/bestTeams/saveTeam.test.ts` → FAIL; implement; → PASS.
- [ ] **Step 3: Mount the buttons**; add a case to `TeamOptimizeStart.test.tsx` and `KqmUx.test.tsx`:
  the button named "Find the best teams" is there and opens the dialog; with it closed, both
  suites' existing assertions pass unchanged.
- [ ] **Step 4: Docs.** README "Modifiche proprie": one bullet (what it does, the folder
  `TeamOptimize/bestTeams/`, the engine hook `KqmRunArgs.own`, the library tool). Fork changelog
  entry in both languages. No edit to the generated `CHANGELOG.md`.
- [ ] **Step 5: Gates.** `npx vitest run libs/gi/page-team` , `cd engine && npx nx run-many -t test --projects='engine-*' --parallel=1`,
  `npx nx typecheck gi-page-team`, `npx biome check .`, `yarn check` (engine part: no new problem vs the baseline).
- [ ] **Step 6: Browser.** With a real database, from Team optimize and from KQM Theorycrafting:
  open, change main, pick characters, lock one, each roll choice, search, stop, search again,
  details, save; at 360 px; with keyboard only. Note the wall time of a search and the sizes it
  used; if it passes 5 minutes, raise `MEASURED` to the browser's real seconds (fewer teams tried) and re-run `searchSizes.test.ts`.
  Export the database before and after an unsaved search: identical.
- [ ] **Step 7: Commit** `feat(bestTeams): the button in both tabs and saving a result as a new team`.
