# Three Teams for Stygian Onslaught Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Regno oscuro / Stygian Onslaught" mode in "Find the best teams" that proposes three teams, one per boss of the current season, sharing no character, weapon or artifact, ranked by bosses beaten within 2:00 and then by total time.

**Architecture:** All site code, in `libs/gi/page-team/src/TeamOptimize/bestTeams/stygian/`; the engine is only read (`stygianFight`, `currentStygianSeason`). The per-team run is extracted from `findBestTeams` and shared. One short run per team gives a `FightTeam`, timed against all three bosses; a pure picker finds the best compatible trio, and full runs against the real bosses settle it.

**Tech Stack:** TypeScript strict, React 18, MUI 5, Nx, Vitest, yarn.

**Spec:** `docs/superpowers/specs/2026-12-24-three-teams-design.md` (Italian; read it with this plan).

## Global Constraints

- Branch `claude/cool-carson-0vezue`; no PR unless asked. No change under `engine/`.
- Paths: `bestTeams/` is `libs/gi/page-team/src/TeamOptimize/bestTeams/`; `stygian/` is `bestTeams/stygian/`; `TeamOptimize/` is its parent.
- Every new file starts with a `// juanlab:` comment. Files under 800 lines, no `any`.
- `BOSS_SECONDS = 120`; difficulties `'fearless' | 'dire'` only; mains 3 to 6; budget 480 s.
- The user's database is written only by a save. "One team" mode's results do not change.
- **HP ÷ DPS is always marked** (the user's request): wherever a boss's time is only HP ÷ DPS (`!stygianFightModelled(boss.id)`), the visible text tag `PS ÷ DPS` / `HP ÷ DPS` stands beside it: the boss before the search, its time in progress, results and alternatives, and the total if any of its times is one.
- Cards use flat colours: no gradients, glows or fades. UI follows `TeamOptimize/DESIGN.md`; 360 px, keyboard, screen reader.
- Strings: namespace `juanlab`, keys `bestTeams.stygian.*`, in both `{it,en}/juanlab.json`.
- Site, one file: `cd libs/gi/page-team && npx vitest run bestTeams/<file>`; slow tier: prefix `TEST_TIER=slow`, file `<file>.slow`. Types: `NX_DAEMON=false npx nx typecheck gi-page-team`. Lint: `npx biome check <paths>`.

## Review Focus

1. Two elements of the Traveler in two teams: one character, never both (Task 3).
2. One owned copy of a weapon wanted by TC members of two teams: only one gets it; two copies allow both (Task 3).
3. A boss immune to the main's element: the time is unknown, not `NaN` or 0, and the team goes elsewhere (Task 4).
4. Between seasons, or the data having no current season: the next season, else a message; never an empty screen (Task 6).
5. Stopped before any trio exists: what was found per boss is shown, with nothing saved (Tasks 5 and 6).

---

### Task 1: One team's run, shared; and its cost

**Files:**
- Create: `bestTeams/teamRunner.ts`, `bestTeams/stygian/stygianTiming.tool.test.ts`
- Modify: `bestTeams/search.ts`
- Test: the existing `search.test.ts`, `search.slow.test.ts`

**Interfaces:**
- Produces: `createTeamRunner(args: { setting: SearchSetting; run: typeof optimizeTeamKqm; isCancelled: () => boolean; isOpen: (c: Pick<Candidate, 'members'>) => boolean }): { calculate(candidate: Candidate, stage: Stage, onRun?: () => void): Promise<RunOutcome>; team(candidate: Candidate): CandidateTeam | undefined }`, with `type RunOutcome = { kind: 'row'; row: BestTeamRow } | { kind: 'dropped'; why: 'conflicts' | 'noWeapon' | 'failed' } | { kind: 'cancelled' }`. It owns the prepared teams and the TC build cache.

- [ ] **Step 1:** Move the body of `calculate`, `teams`, `cache`, `cacheKeyOf` and `knownBuilds` from `search.ts` to `teamRunner.ts`; `search.ts` keeps rows, counts and clock.
- [ ] **Step 2:** Run `npx vitest run bestTeams/search` and `TEST_TIER=slow npx vitest run bestTeams/search.slow`. Expected: PASS with no edited expectation.
- [ ] **Step 3:** In the tool test, time for Hu Tao, Chasca and Wanderer (20 candidates each): choosing candidates, one estimate, one full run. Print seconds and `(480 - 3 * 3 * full) / estimate`, the estimates that fit. Run with `TEST_TIER=tools`.
- [ ] **Step 4:** Write the figures in the spec under **Durata**. If fewer than 18 estimates fit for the slowest three mains, stop and report before Task 5.
- [ ] **Step 5:** Commit `refactor(bestTeams): one team's run shared, and its cost for three teams`.

### Task 2: A team's fight, outside React

**Files:**
- Modify: `TeamOptimize/fightTeam.ts` (extract, hooks keep their behaviour)
- Create: `bestTeams/stygian/teamFight.ts`
- Test: `bestTeams/stygian/teamFight.slow.test.ts`

**Interfaces:**
- Produces, in `fightTeam.ts`: `playedApplications(args, isCancelled): Promise<FightApplications | undefined>` (the async body of `useRotationApplications`) and `fightEvaluations(database, teamId, gender, settings, { cocoon, opening }): CocoonEvaluations` (the steps of `useCocoonEvaluations`, which keeps its own pauses).
- Produces, in `teamFight.ts`: `rowFightTeam(database: ArtCharDatabase, team: CandidateTeam, row: BestTeamRow, gender: GenderKey, i18n: i18n, cocoon: boolean): Promise<FightTeam | undefined>`. `cocoon`: true only when `MOONGECKO_BOSS` is in the season.

- [ ] **Step 1:** Failing slow test: for one team of real builds, `stygianFight(boss, 'fearless', await rowFightTeam(...)).seconds` is within 2% of the seconds `useTeamFight` gives in Team optimize for the same saved team and boss, for each of the bosses 1014061, 1012063 and 1009061.
- [ ] **Step 2:** Second test: the time against a boss from a run at the neutral enemy (level 105, every RES 10%) is within 10% of that from a run with the boss as its enemy. If it is not, record the gap in the spec and use the measured value as the margin in Task 5.
- [ ] **Step 3:** Run them: FAIL, `rowFightTeam` not defined. Extract and implement. Run again: PASS.
- [ ] **Step 4:** Run `npx vitest run TeamOptimize/fightTeam TeamOptimize/enemyReplay`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bestTeams): a found team's fight against a boss`.

### Task 3: What two teams cannot share

**Files:** Create `bestTeams/stygian/sharing.ts`; test `bestTeams/stygian/sharing.test.ts`

**Interfaces:**
- Produces: `interface TeamUse { characters: LocationCharacterKey[]; weaponIds: string[]; artifactIds: string[]; copies: { key: WeaponKey; refinement: number }[] }`; `useOf(row: BestTeamRow, sources: CandidateTeam['sources']): TeamUse` (`copies`: weapons of owned TC members); `fitTogether(uses: readonly TeamUse[], owned: readonly { id: string; key: WeaponKey; refinement: number }[]): boolean`.

- [ ] **Step 1:** Failing tests, each asserting `fitTogether`: same character → `false`; `TravelerAnemo` and `TravelerGeo` → `false`; same artifact id → `false`; same weapon id → `false`; two TC members on Favonius Sword with one copy → `false`, with two of that refinement → `true`; the only copy held by a real build of another team → `false`; two characters not owned on the same weapon → `true`; three disjoint teams → `true`.
- [ ] **Step 2:** Run: FAIL. Implement (copies left = owned with that key and refinement, less those in any `weaponIds`). Run: PASS.
- [ ] **Step 3:** Commit `feat(bestTeams): what two teams cannot share`.

### Task 4: The best trio

**Files:** Create `bestTeams/stygian/trio.ts`; test `bestTeams/stygian/trio.test.ts`

**Interfaces:**
- Consumes: `TeamUse`, `fitTogether`.
- Produces: `interface TimedTeam { id: string; use: TeamUse; seconds: (number | undefined)[]; erShort: boolean }` (`seconds[i]`: against boss `i`; undefined: not beaten in `FIGHT_LIMIT`); `interface Trio { teams: (TimedTeam | undefined)[]; beaten: number; total: number }`; `bestTrio(teams: readonly TimedTeam[], owned): Trio | undefined`; `alternatives(trio: Trio, boss: number, teams, owned, max?: number): TimedTeam[]` (default 2).
- Order: most teams assigned with known seconds; most `<= BOSS_SECONDS`; fewest `erShort`; lowest total; then ids, so that it is deterministic.

- [ ] **Step 1:** Failing tests: assigns each team to the boss that lowers the total (`[60,200,200]`, `[200,70,200]`, `[200,200,80]` → total 210); prefers three at 119 s to `50 + 50 + 130`; a faster team sharing a character loses to a slower one that fits; `undefined` seconds never assigned while another choice exists; two compatible teams only → a trio with one `undefined` and `beaten` counted on two; no team → `undefined`; `alternatives` fit the other two teams and exclude the one shown.
- [ ] **Step 2:** Speed test: 80 teams picked in under 200 ms.
- [ ] **Step 3:** Run: FAIL. Implement by going through each boss's teams in order of time, abandoning a branch that cannot beat the best so far. Run: PASS.
- [ ] **Step 4:** Commit `feat(bestTeams): the best three teams for three bosses`.

### Task 5: The search

**Files:** Create `bestTeams/stygian/searchThree.ts`, `bestTeams/stygian/nextTeam.ts`; tests `searchThree.test.ts`, `nextTeam.test.ts`, `searchThree.slow.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 4, `candidateTeams`, `searchMainRolls`.
- Produces: `findThreeTeams(args: Omit<FindBestTeamsArgs, 'main' | 'locked' | 'standard' | 'rollKey' | 'onProgress' | 'choose'> & { mains: readonly CharacterKey[]; bosses: readonly StygianBoss[]; difficulty: StygianDifficultyKey; standardOf: (main: CharacterKey) => KqmStandard; onProgress?: (p: ThreeProgress) => void }): Promise<ThreeOutcome>`; `ThreeOutcome { trio?: Trio; rows: Map<string, BestTeamRow>; alternatives: TimedTeam[][]; tried: number; interrupted: boolean; budgetCut: boolean; without: CharacterKey[] }` (`without`: mains no team could be made for).
- Produces: `nextTeam(waiting: ReadonlyMap<CharacterKey, readonly Candidate[]>, tried: ReadonlyMap<CharacterKey, number>, trio: Trio | undefined): Candidate | undefined`.

- [ ] **Step 1:** Failing `nextTeam` tests: before every main has 3 tries, the main with fewest goes first, by its candidates' score; after that, the best scored candidate with no character of two of the trio's teams, for the boss with the longest time; none compatible → the best scored one left; nothing waiting → `undefined`.
- [ ] **Step 2:** Implement `nextTeam`; PASS.
- [ ] **Step 3:** Failing `searchThree` tests with a fake `run`: the estimates use the neutral enemy at the difficulty's level, the full runs the boss's preset (`stygianPresetKey(boss.id, boss.main)`, `stygianEnemy`); every team of the final trio is a full run; a full run that turns out slower lets an alternative in; the open team's enemy, extra buffs and written rotation are not used; cancelling returns `interrupted: true` with the best trio so far; the user's database is identical before and after.
- [ ] **Step 4:** Implement: estimates up to half the budget, then full runs of the leading trio until all three are full or the time is over (the first trio's full runs are always made). A full run is of a (team, boss) pair and replaces the estimate for that boss only.
- [ ] **Step 5:** Slow test on a real database of 12 built characters: three disjoint teams within 480 s. Run: PASS.
- [ ] **Step 6:** Commit `feat(bestTeams): search of three teams for the season's bosses`.

### Task 6: The mode in the dialog

**Files:**
- Create: `stygian/StygianMode.tsx`, `stygian/MainsPicker.tsx`, `stygian/TrioResults.tsx`, `stygian/useThreeTeams.ts`, `stygian/mainsChoice.ts`; tests `mainsChoice.test.ts`, `StygianMode.test.tsx`
- Modify: `BestTeamsDialog.tsx` (mode selector), `prefs.ts` (`mode?: 'one' | 'stygian'`, `mains?: CharacterKey[]`, `difficulty?: StygianDifficultyKey`), both `juanlab.json`

**Interfaces:**
- Produces: `HpOverDpsTag` (`stygian/HpOverDpsTag.tsx`): the text tag with its tooltip, rendered nothing for a modelled boss (`{ bossId: number }`, or `{ bossIds: readonly number[] }` for the total).
- Produces: `defaultMains(built: readonly CharacterKey[], library: RotationLibrary): CharacterKey[]` (up to 6, highest library DPS first, one Traveler); `seasonShown(date?: string): StygianSeason | undefined` (current, else next).

- [ ] **Step 1:** Failing tests: `defaultMains` keeps built characters only, sorted, at most 6; `seasonShown('2026-12-24')!.bosses` equals `[1014061, 1012063, 1009061]`; past the last season `undefined`, and the mode says there is no season's data; with 2 mains "Cerca" is disabled and its reason shown; a time over 120 s says by how much; boss 1009061 has the text `HP ÷ DPS` beside its name before the search, beside its time in the results, in its alternatives and beside the total, while 1014061 and 1012063 have none; a total of modelled bosses only has none; a boss without a team says so; stopping keeps what was found; switching back to "Un team" keeps its results; the choice comes back at the next opening.
- [ ] **Step 2:** Implement, reusing `CharacterPicker` (no locks), `RollsSelect`, `BestTeamRowItem`'s member parts and `DialogParts`. "Come il main" shows no number here. Times as `m:ss`.
- [ ] **Step 3:** Run `npx vitest run bestTeams`. Expected: PASS, including the "Un team" tests as they were.
- [ ] **Step 4:** Commit `feat(bestTeams): three teams for Stygian Onslaught in the dialog`.

### Task 7: Saving the three teams

**Files:** Modify `saveTeam.ts` (`SaveOptions.enemy?: TeamEnemy`, over the open tab's), `BestTeamsButton.tsx`; create `stygian/saveThree.ts`; test `stygian/saveThree.slow.test.ts`

**Interfaces:**
- Produces: `saveThreeTeams(database: ArtCharDatabase, outcome: ThreeOutcome, options: Omit<SaveOptions, 'name'> & { nameOf: (row: BestTeamRow, boss: StygianBoss) => string; bosses: readonly StygianBoss[]; difficulty: StygianDifficultyKey }): Promise<string[]>`. All or nothing: a failure removes the teams already made.

- [ ] **Step 1:** Failing tests: three teams, each with `appliedStygianPreset(team)` giving its boss and difficulty; the time Team optimize computes is within 2% of the row's; a throw on the third leaves the database as it was; a trio with one missing saves two.
- [ ] **Step 2:** Implement; run it and `saveTeam.slow`. Expected: PASS.
- [ ] **Step 3:** Commit `feat(bestTeams): the three teams saved, each with its boss`.

### Task 8: Texts and whole check

- [ ] **Step 1:** README (the "Trova i team migliori" entry) and a changelog entry in both languages.
- [ ] **Step 2:** Run the page suite, the slow `bestTeams` tests, typecheck, Biome and `nx build frontend`. Expected: all pass.
- [ ] **Step 3:** In Chromium at 1280 and 360 px, in Italian: search with 3 and with 6 mains, stop one midway, save, open a saved team and compare its time; no console error, no overflow. Record the times in the spec.
- [ ] **Step 4:** Commit and push.
