# Three Teams for Stygian Onslaught Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Regno oscuro / Stygian Onslaught" mode in "Find the best teams" that proposes three teams, one per boss of the current season, sharing no character, weapon or artifact, ranked by bosses beaten within 2:00 and then by total time.

**Architecture:** All site code, new files in `libs/gi/page-team/src/TeamOptimize/bestTeams/stygian/`; the engine is only read (`enemyFight`, `stygianBosses`, `currentStygianSeason`; `stygianFight` and `stygianBoss` are not exported, so a boss is timed with `enemyFight(bossEnemy(...), fight)`). The mode has **no open team** (`openTeamId: ''`): the enemy is given to the search, every real build is the gear worn, so real builds of two characters never share a piece. One short run of a team against a **neutral enemy** (the difficulty's level, every RES 10%, no Energy at the start) gives a `FightTeam` timed against every boss of its **play class** (bosses that agree on `freezeImmune`); a pure picker finds the best trio; when the mains' best teams want the same supports, candidates are **asked again without the other two teams' characters**; full runs against the real bosses settle the trio, each prepared without the weapons the other two hold.

**Tech Stack:** TypeScript strict, React 18, MUI 5, Nx, Vitest, yarn.

**Spec:** `docs/superpowers/specs/2026-12-24-three-teams-design.md` (Italian; read it with this plan).

## Global Constraints

- Branch `claude/cool-carson-0vezue`; the draft PR #137 is open, never merged without the user's ask. No change under `engine/`.
- Paths: `bestTeams/` is `libs/gi/page-team/src/TeamOptimize/bestTeams/`; `stygian/` is `bestTeams/stygian/`; `TeamOptimize/` is its parent.
- Every new file starts with a `// juanlab:` comment. Files under 800 lines, no `any`.
- `BOSS_SECONDS = 120`; difficulties `'fearless' | 'dire'` only; mains 3 to 6; budget `THREE_BUDGET = { seconds: 480, overrun: 520 }`.
- The user's database is written only by a save. "One team" mode's results do not change: its existing tests pass with no edited expectation.
- **HP ÷ DPS is always marked** (the user's request): wherever a boss's time is only HP ÷ DPS (`hpOverDps(boss.id)`, i.e. `!stygianFightModelled`), the visible text tag `PS ÷ DPS` / `HP ÷ DPS` stands beside it: the boss before the search, its time in progress, results and alternatives, and the total if any of its times is one. Text, not colour or tooltip alone.
- Cards use flat colours: no gradients, glows or fades. UI follows `TeamOptimize/DESIGN.md`; 360 px, keyboard, screen reader.
- Strings: namespace `juanlab`, keys `bestTeams.stygian.*`, in both `libs/gi/localization/assets/locales/{it,en}/juanlab.json`; boss names with `stygianBossName` (`@genshin-optimizer/gi/ui`).
- Site, one file (verified): `cd libs/gi/page-team && npx vitest run src/TeamOptimize/bestTeams/<file>`; slow tier: prefix `TEST_TIER=slow`, file `<file>.slow`. A run takes 40-60 s to start. Types: `NX_DAEMON=false npx nx typecheck gi-page-team`; lint: `npx biome check <paths>` (both from the draft, not run while planning).

## Review Focus

1. Two elements of the Traveler, or one character, in two teams: never (`fits`, Task 3 test; the outcome of a search, Task 5 test).
2. One owned copy of a weapon wanted by TC members of two teams, or worn by a real build of another team: one team holds it, two copies allow both (Task 2 test on `tcKqmSettings`, Task 5 test on the second full run).
3. A time that is unknown (not within 600 s, or an immune element): `undefined`, never `NaN` or 0, and the team is placed elsewhere while another choice exists (Task 4 test, Task 3 test).
4. A boss that can be frozen among bosses that cannot (this season's Glacial Wolf): a Hydro + Cryo team is timed once per play class, not from one neutral run: measured 282 s against 373 s (Task 4 test, Task 5 test).
5. Stopped, out of time, or fewer than three usable mains: the bosses covered are shown with their `HP ÷ DPS` tags, Save is off until every shown team is settled, and the database is identical (Task 5 test, Task 8 test).

## Parallel work

One checkout, 4 cores: at most 3 implementers at once, each running only its own test files; typecheck and slow tests never while another slow test runs. Implementers do not commit, stage or stash: the controller commits each task after its checks, then has it reviewed. No file belongs to two tasks of one wave.

| Wave | Tasks | Files owned |
| --- | --- | --- |
| 1 | 1, 2, 3 | 1: `search.ts`, `teamRunner.ts`, `searchClock.ts` + tests. 2: `candidateTeam.ts`, `memberSource.ts`, `stygian/season.ts`, tests `candidateTeam.test.ts`, `memberSource.test.ts`, `mainRolls.test.ts`, `stygian/season.test.ts`. 3: `stygian/types.ts`, `trio.ts`, `asks.ts`, `sharing.ts` + tests |
| 2 | 4, 7 | 4: `TeamOptimize/fightTeam.ts`, `stygian/teamFight.ts` + tests. 7: `stygian/HpOverDpsTag.tsx`, `TrioResults.tsx`, `MainsPicker.tsx`, `mainsChoice.ts`, `timeText.ts` + tests, both `juanlab.json` |
| 3 | 5, 6 | 5: `stygian/searchThree.ts` + tests. 6: `saveTeam.ts`, `stygian/saveThree.ts` + tests |
| 4 | 8 | `stygian/StygianMode.tsx`, `useThreeTeams.ts`, `BestTeamsDialog.tsx`, `DialogShell.tsx`, `CharacterPicker.tsx`, `RollsSelect.tsx`, `prefs.ts`, `useBestTeams.ts`, `BestTeamsButton.tsx`, both `juanlab.json`, tests |
| 5 | 9 | README, whole check |

---

### Task 1: One team's run, shared

**Files:** Create `bestTeams/teamRunner.ts`; modify `bestTeams/search.ts`, `bestTeams/searchClock.ts`; tests: the existing `search.test.ts`, `searchStages.test.ts`, `search.slow.test.ts`, and `searchClock.test.ts` (added to).

**Interfaces:**
- Produces, in `teamRunner.ts`: `type Candidate` (moved from `search.ts`, re-exported there); `type RunOutcome = { kind: 'row'; row: BestTeamRow; team: CandidateTeam } | { kind: 'dropped'; why: NoTeam | 'failed' } | { kind: 'cancelled' }`; `createTeamRunner(args: { run: typeof optimizeTeamKqm; isCancelled: () => boolean; isOpen: (c: Pick<Candidate, 'members'>) => boolean; clock?: { run(stage: Stage): () => void } }): { calculate(setting: SearchSetting, candidate: Candidate, stage: Stage): Promise<RunOutcome> }`. It owns the prepared teams (one per `setting` object and candidate) and the TC build cache (`tcCacheKey` with `setting.standard`, shared by every setting). It times a run with `clock` exactly where `calculate` does today.
- Produces, in `searchClock.ts`: `createSearchClock(now: () => number, budget: { seconds: number; overrun: number } = { seconds: SEARCH_BUDGET_SECONDS, overrun: OVERRUN_SECONDS })`, which also returns `elapsed(): number` and `expected(stage: Stage): number`; `fits()` reads `budget`. `sizes` is unchanged.

- [ ] **Step 1:** Failing tests in `searchClock.test.ts`: `'a budget of its own: a 10 s full run fits at 465 s of 480, not at 475 s'` (`fits()` true, then false); `'expected: the reference machine’s until a run is timed'` (`expected('estimate')` is `MEASURED.estimate`, `expected('full')` is `FULL_OVER_ESTIMATE * MEASURED.estimate`).
- [ ] **Step 2:** Move the body of `calculate`, `teams`, `cache`, `cacheKeyOf` and `knownBuilds` from `search.ts` to `teamRunner.ts`; `findBestTeams` keeps `rows`, `dropped`, `left` and the clock, and applies each `RunOutcome` to them as today.
- [ ] **Step 3:** Run `npx vitest run src/TeamOptimize/bestTeams/search` and `TEST_TIER=slow npx vitest run src/TeamOptimize/bestTeams/search.slow`. Expected: PASS, no expectation edited.
- [ ] **Step 4:** Commit `refactor(bestTeams): one team's run shared, a clock with its own budget`.

### Task 2: A search with no open team: its enemy, its weapons, its season

**Files:** Modify `bestTeams/candidateTeam.ts`, `bestTeams/memberSource.ts`; create `stygian/season.ts`; tests `stygian/season.test.ts`, and added to `candidateTeam.test.ts`, `memberSource.test.ts`, `mainRolls.test.ts`.

**Interfaces:**
- Produces, in `candidateTeam.ts`: `SearchSetting.enemy?: TeamEnemy` (the enemy every team is made against, over the open tab's) and `SearchSetting.taken?: ReadonlySet<string>` (weapon ids no TC member is dealt); `candidateSettings` takes them (`TabOf & Pick<SearchSetting, 'standard' | 'enemy' | 'taken'>`). `openTeamId: ''` is "no open team": default settings, no team switches, `enemy` or else the default enemy (`{ enemyOverride: {} }`).
- Produces, in `memberSource.ts`: `tcKqmSettings(database, sources, kqm, taken: ReadonlySet<string> = new Set())`: a taken copy is neither free nor dealt.
- Produces, in `season.ts`: `type Season = NonNullable<ReturnType<typeof currentStygianSeason>>`; `seasonShown(date?: string): { season: Season; bosses: StygianBoss[]; upcoming: boolean } | undefined` (current, else next); `levelOf(difficulty: StygianDifficultyKey): number`; `bossEnemy(boss: StygianBoss, difficulty: StygianDifficultyKey): TeamEnemy` (`stygianEnemy(boss.id, boss.main, level)`, `enemyPreset: stygianPresetKey(boss.id, boss.main)`); `neutralEnemy(difficulty: StygianDifficultyKey, freezeImmune: boolean): TeamEnemy` (`{ enemyOverride: { enemyLevel }, fightSettings: { fullEnergy: false }, freezeImmune }`); `interface PlayClass { freezeImmune: boolean; bosses: number[] }` (indexes); `playClasses(bosses: readonly StygianBoss[]): PlayClass[]` (the class with most bosses first); `canFreeze(members: readonly CharacterKey[]): boolean` (a Hydro and a Cryo member); `hpOverDps(bossId: number): boolean`.

- [ ] **Step 1:** Failing tests, `season.test.ts`: `seasonShown('2026-12-24')!.bosses.map((b) => b.id)` equals `[1014061, 1012063, 1009061]`, `upcoming` false; `seasonShown('2030-01-01')` is `undefined`; `playClasses` of that season is `[{ freezeImmune: true, bosses: [0, 1] }, { freezeImmune: false, bosses: [2] }]`; `canFreeze(['KamisatoAyaka', 'Shenhe', 'SangonomiyaKokomi', 'KaedeharaKazuha'])` true, of `['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']` false; `hpOverDps(1009061)` true, `hpOverDps(1014061)` false; `appliedStygianPreset(bossEnemy(boss, 'dire'))` gives that boss and `'dire'`; `startsWithoutEnergy(neutralEnemy('fearless', true))` true.
- [ ] **Step 2:** Failing tests, `memberSource.test.ts`: `'a taken copy is not dealt'` (one Favonius Sword, taken: the owned TC member's `lockedWeapons` has no Favonius Sword and `excludedWeaponMembers.FavoniusSword` names it; a second copy not taken: locked at that copy's refinement). `candidateTeam.test.ts`: `'no open team: the enemy given'` (`prepareTeam` with `openTeamId: ''` and `enemy: bossEnemy(...)`: `work.teams.get(teamId)!.enemyPreset` is the boss's, every real member's source `from: 'equipped'`); `'no open team, no enemy: the default enemy'` (no throw). `mainRolls.test.ts`: `'no open team: the rolls of the gear worn'` (`searchMainRolls({ openTeamId: '', kqmTab: false, … })` returns rolls for a built main).
- [ ] **Step 3:** Run them: FAIL. Implement. Run the three files and `stygian/season`: PASS, the older tests unedited.
- [ ] **Step 4:** Commit `feat(bestTeams): a search with no open team, its enemy and the weapons it may not deal`.

### Task 3: The best trio, and what to ask next

**Files:** Create `stygian/types.ts`, `stygian/trio.ts`, `stygian/asks.ts`, `stygian/sharing.ts`; tests `trio.test.ts`, `asks.test.ts`, `sharing.test.ts`. Pure: no database written, no run.

**Interfaces:**
- `types.ts`: `BOSS_SECONDS = 120`; `interface TimedTeam { id: string; main: CharacterKey; characters: LocationCharacterKey[]; gear: string[]; seconds: (number | undefined)[]; full: boolean[]; erShort: boolean }` (`id`: members sorted, joined with `|`; `gear`: weapon and artifact ids of its real builds; `seconds[i]`: against boss `i`, undefined when unknown; `full[i]`: that time is a full run's against boss `i`); `interface Trio { teams: (TimedTeam | undefined)[]; beaten: number; covered: number; total: number | undefined }` (`total`: only when every boss has a known time); `interface TrioRow { boss: StygianBoss; team?: TimedTeam; row?: BestTeamRow; seconds?: number; settled: boolean; copies: string[]; alternatives: { team: TimedTeam; row: BestTeamRow; seconds: number | undefined }[] }`; `interface ThreeOutcome { rows: TrioRow[]; beaten: number; total: number | undefined; difficulty: StygianDifficultyKey; worn: string[]; tried: number; interrupted: boolean; budgetCut: boolean; without: CharacterKey[] }` (`without`: mains no team could be made for; `worn`: the mains' real weapons, never dealt); `interface ThreeProgress { stage: Stage; done: number; total: number; members?: CharacterKey[]; rows: TrioRow[] }`.
- `trio.ts`: `fits(a: TimedTeam, b: TimedTeam): boolean` (no character, no gear id in common); `bestTrio(teams: readonly TimedTeam[], bosses?: number): Trio | undefined`; `alternatives(trio: Trio, boss: number, teams: readonly TimedTeam[], max?: number): TimedTeam[]` (default 2). Order of trios: most `beaten` (`seconds <= BOSS_SECONDS`); most `covered` (bosses with a team of known time); fewest `erShort`; lowest sum of known times; then ids, so that it is deterministic.
- `asks.ts`: `interface Ask { boss: number; main: CharacterKey; without: LocationCharacterKey[] }`; `asks(trio: Trio | undefined, mains: readonly CharacterKey[]): Ask[]`. No trio: one per main, `without: []`. Else the bosses in order of need (no team; not beaten, the longest first; then the longest), and for each the mains not among the other two teams' characters (that boss's own main first), `without` being those characters, sorted.
- `sharing.ts`: `interface OwnedWeapon { id: string; key: WeaponKey; refinement: number }`; `teamId(members: readonly CharacterKey[]): string`; `timedTeam(row: BestTeamRow, seconds: (number | undefined)[], full: boolean[]): TimedTeam`; `wornWeapons(database: ArtCharDatabase, characters: readonly CharacterKey[]): string[]` (weapon ids of those with a complete worn build, `memberSource`); `copiesOf(team: Pick<CandidateTeam, 'tc' | 'sources' | 'teamOpt'>, row: Pick<BestTeamRow, 'result'>, owned: readonly OwnedWeapon[], taken: ReadonlySet<string>): string[]` (for each owned TC member whose build's weapon is one of its `lockedWeapons`: the id of a copy of that key and refinement not in `taken` nor already given).

- [ ] **Step 1:** Failing `trio.test.ts`: assigns each team to the boss that lowers the total (`[60,200,200]`, `[200,70,200]`, `[200,200,80]` → total 210, `beaten` 3); prefers three at 119 s to `50 + 50 + 130`; `'TravelerAnemo and TravelerGeo never fit'` and `'a shared artifact id never fits'` (`fits` false; three disjoint teams true); a faster team sharing a character loses to a slower one that fits; `'an unknown time is not assigned while another choice exists'` (`[undefined,90,90]` goes to boss 1 or 2); two compatible teams only → `covered` 2, one slot `undefined`, `total` undefined; two beaten and one boss uncovered beats three covered with one beaten; no team → `undefined`; `alternatives` fit the other two teams, exclude the one shown, at most 2; `'80 teams in under 200 ms'`.
- [ ] **Step 2:** Failing `asks.test.ts`: no trio, mains `[A, B, C]` → three asks with `without: []`; a trio with boss 2 uncovered → the first ask is for boss 2, its `without` the 8 characters of the other two teams, its mains only those not among them; a boss over 120 s comes before one within; that boss's current main is first. `sharing.test.ts`: `copiesOf` gives the R5 copy's id, and with it in `taken` the R1 copy's (the build's refinement 1), and `[]` for a member not owned or a weapon not locked; `wornWeapons` leaves out a character with 4 artifacts; `timedTeam(...).characters` of a Traveler is `['Traveler']`.
- [ ] **Step 3:** Run: FAIL. Implement (`bestTrio`: each boss's teams by time, a branch abandoned when it cannot beat the best so far). Run: PASS.
- [ ] **Step 4:** Commit `feat(bestTeams): the best three teams for three bosses, and what to try next`.

### Task 4: A found team's fight, outside React

**Files:** Modify `TeamOptimize/fightTeam.ts` (extract; the hooks keep their timers and their behaviour); create `stygian/teamFight.ts`; tests `stygian/teamFight.test.ts`, `stygian/teamFight.slow.test.ts`.

**Interfaces:**
- Consumes: `SearchSetting.enemy`, `bossEnemy`, `neutralEnemy` (Task 2); `kqmTeamOverrides`, `simTeamFor`, `memberNamesOf`, `enemyFight`.
- Produces, in `fightTeam.ts`: `type ApplicationsArgs = Pick<WrittenOptions, 'kqm' | 'text' | 'opener' | 'timing' | 'frameData' | 'team' | 'names' | 'members' | 'database' | 'teamId' | 'gender'>`; `playedApplications(args: ApplicationsArgs, isCancelled: () => boolean, pause?: () => Promise<void>): Promise<FightApplications | undefined>` (the two plays of `useRotationApplications`, `pause` between them; the hook passes its `setTimeout`); `fightEvaluationSteps(database: ArtCharDatabase, teamId: string, gender: GenderKey, settings: EvaluationSettings, options: { cocoon?: boolean; opening?: Partial<Record<CharacterKey, TeamOptAttack[]>> }): { value: CocoonEvaluations; steps: (() => void)[] }` (the steps of `useCocoonEvaluations`, which still spaces them); `fightEvaluations(…same arguments): CocoonEvaluations` (all the steps at once).
- Produces, in `teamFight.ts`: `rowFightTeam(args: { setting: SearchSetting; team: CandidateTeam; row: BestTeamRow; cocoon?: boolean; isCancelled?: () => boolean }): Promise<FightTeam | undefined>`, as `KqmMode.tsx` builds it for a KQM result: `evaluation: row.result.after`, `attacks: row.result.played!.attacks`, `rotationTime: row.result.played!.rotationTime`, settings from `kqmTeamOverrides(work, team.teamId, team.teamOpt, row.result)`, applications played with `kqm: true`, the row's rotation text, opener and timing, `simTeamFor(members, work, team.teamOpt.kqm, row.result.builds)`, `enemyOverride` of `setting.enemy`, `teamData: {}` (a played attack carries its element); `bossSeconds(fight: FightTeam, boss: StygianBoss, difficulty: StygianDifficultyKey): number | undefined` (`enemyFight(bossEnemy(boss, difficulty), fight)?.seconds`); `rowSeconds(args: { setting: SearchSetting; team: CandidateTeam; row: BestTeamRow; bosses: readonly StygianBoss[]; difficulty: StygianDifficultyKey; isCancelled?: () => boolean }): Promise<(number | undefined)[]>` (`cocoon` when `MOONGECKO_BOSS` is among them; every boss undefined when there is no fight).

- [ ] **Step 1:** Failing `teamFight.test.ts`: `'an immune element gives no time, not NaN'`: a `FightTeam` of Hydro DPS only against boss 1001061 (Hydro immune) → `bossSeconds` is `undefined`; with 100 000 of Pyro DPS too → a finite number above 0.
- [ ] **Step 2:** Failing `teamFight.slow.test.ts` (Hu Tao and Yelan on real builds, Xingqiu and Zhongli TC at 28 rolls, the rotation of `search.slow.test.ts`; one estimate per enemy): `'a run against the neutral enemy times a boss as a run against that boss does'`: for 1014061, 1012063 and 1009061 at `'fearless'`, `bossSeconds` from the neutral run is within 1% of that from the run with `bossEnemy` (measured while planning: 0 to 0.3%); every attack of `row.result.played!.attacks` has an `element`. `'a team that freezes is timed in its own play class'` (Ayaka real, Shenhe, Kokomi and Kazuha TC, `KaedeharaKazuha E Q -> SangonomiyaKokomi E -> Shenhe E Q -> KamisatoAyaka D E Q N2 CA N2 CA -> KaedeharaKazuha E -> KamisatoAyaka D N2 CA N2 CA`): the Wolf's time from `neutralEnemy('fearless', false)` is within 1% of the run against the Wolf, and from `neutralEnemy('fearless', true)` more than 10% away (measured: 282 s and 373 s).
- [ ] **Step 3:** Run them: FAIL, `rowFightTeam` not defined. Extract and implement. Run again: PASS.
- [ ] **Step 4:** Run `npx vitest run src/TeamOptimize/fightTeam src/TeamOptimize/enemyReplay src/TeamOptimize/KqmUx`. Expected: PASS, unedited.
- [ ] **Step 5:** Commit `feat(bestTeams): a found team's fight against a boss`.

### Task 5: The search

**Files:** Create `stygian/searchThree.ts`; tests `searchThree.test.ts`, `searchThree.slow.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 to 4, `candidateTeams`, `searchMainRolls`, `rollChoiceStandard`, `passAdded`.
- Produces: `THREE_BUDGET = { seconds: 480, overrun: 520 }`, `FIRST_LIMIT = 12`, `ASK_LIMIT = 4`, `SEED = 2`, `FULLS_KEPT = 6`, `FULLS_MAX = 9`; `interface FindThreeTeamsArgs { database: ArtCharDatabase; mains: readonly CharacterKey[]; pool: readonly CharacterKey[]; bosses: readonly StygianBoss[]; difficulty: StygianDifficultyKey; roll: RollChoice; constellations?: ChosenConstellations; library: RotationLibrary; gender: GenderKey; i18n: i18n; onProgress?: (p: ThreeProgress) => void; isCancelled?: () => boolean; run?: typeof optimizeTeamKqm; choose?: typeof candidateTeams; rollsOf?: typeof searchMainRolls; secondsOf?: typeof rowSeconds; now?: () => number }`; `findThreeTeams(args: FindThreeTeamsArgs): Promise<ThreeOutcome>`.

How it goes (each number a constant above):
1. A copy of the database (`clone`, `passAdded`), `openTeamId: ''`, `kqmTab: false`. `worn = wornWeapons(copy, mains)`: in every setting's `taken`. Each main's standard: `rollChoiceStandard(roll, await rollsOf(main))`, `'good'` for a main with no rolls under "Come il main". A main's companions: `pool` and the other mains.
2. Seed: `choose` for each main (`limit: FIRST_LIMIT`), then `SEED` estimates of each, in turns. An estimate: one short run per play class the team needs (all bosses from the first class unless `canFreeze(members)` and there are two), against `neutralEnemy`, then `secondsOf` for that class's bosses. A team is tried once (`teamId`).
3. While `elapsed() + FULLS_KEPT * expected('full') < THREE_BUDGET.seconds`: `bestTrio`, then the first of `asks(trio, mains)` whose candidates (`choose` with the pool less `without`, `limit: ASK_LIMIT`, kept by main and `without`) hold a team not tried: estimate it. No ask has one: go on.
4. Settle: the first boss of `bestTrio` whose team has no full run against it, or whose `copies` clash with another settled team's: a full run with `enemy: bossEnemy`, `taken`: `worn`, the other two teams' real weapon ids and the `copies` of those already settled; its time replaces the estimate for that boss only. Until all three are settled, `FULLS_MAX`, or `!clock.fits()` once the first three are made. Then `alternatives` (estimates) for each boss.
5. Cancelled or out of time: the trio as it stands, `settled` only where true. The workers are released as `findBestTeams` does.

- [ ] **Step 1:** Failing `searchThree.test.ts` (fake `run`, `choose`, `rollsOf`, `secondsOf`, clock; `testRuns.ts`' helpers): `'estimates against the neutral enemy at the difficulty’s level, full runs against the boss'` (the team of a `skipRankings` run has no `enemyPreset`, `enemyLevel` 110 at `'dire'` and `fightSettings.fullEnergy === false`; a full run's has `stygianPresetKey(boss.id, boss.main)`); `'every team of a finished search is settled'` (`row.stage === 'full'`, `settled`); `'three mains that want Bennett: asked again without the other two teams'` (a `choose` call whose `pool` lacks the 8 characters of the other two; the three rows share no character); `'both Travelers considered: one in the trio'`; `'one copy for two teams'` (one Favonius Sword, an owned TC member wanting it in two teams: the second full run's `teamOpt.kqm.lockedWeapons` has none; with two copies both have one; no id of `rows[i].copies` twice); `'a main’s worn weapon is dealt to no one'`; `'a team that can freeze is estimated once per play class'` (2 short runs, 1 for a team that cannot); `'a full run slower than its estimate lets another team in'`; `'"Come il main": each main’s own standard'` (`rollsOf` 20 and 30 → the runs' `teamOpt.kqm.standard`); `'two usable mains'` (`without` has the third, `rows[2].team` undefined, `beaten` on two); `'stopped during the seed'` (`interrupted`, no row settled, what was found per boss); `'out of time'` (a clock of 60 s runs: the seed and the first trio's three full runs are still made, `budgetCut`); `'the user’s database is not written'` (`stored(database)` equal before and after, also when cancelled).
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** `searchThree.slow.test.ts`: a database of 12 characters on real builds and 2 owned without, 3 mains, the real run: three settled rows, no character, weapon id or artifact id in two of them, in under 120 s. Run with `TEST_TIER=slow`: PASS; note its seconds and the runs made in the commit message.
- [ ] **Step 4:** Commit `feat(bestTeams): search of three teams for the season's bosses`.

### Task 6: Saving the three teams

**Files:** Modify `bestTeams/saveTeam.ts`; create `stygian/saveThree.ts`; tests `stygian/saveThree.slow.test.ts`, and the existing `saveTeam.test.ts`, `saveTeam.slow.test.ts` unedited.

**Interfaces:**
- Produces, in `saveTeam.ts`: `SaveOptions.enemy?: TeamEnemy` and `SaveOptions.taken?: ReadonlySet<string>` (both into `candidateSettings`; `openTeamId: ''`: no open team); `saveRow(database: ArtCharDatabase, row: BestTeamRow, options: SaveOptions): Promise<{ teamId: string; undo: () => void }>` (`saveBestTeam` returns its `teamId`; `undo` removes all it made).
- Produces, in `saveThree.ts`: `saveThreeTeams(database: ArtCharDatabase, outcome: ThreeOutcome, options: Pick<SaveOptions, 'i18n' | 'gender'> & { nameOf: (boss: StygianBoss, row: BestTeamRow) => string }): Promise<string[]>`: the settled rows, each with `enemy: bossEnemy(row.boss, outcome.difficulty)` and `taken`: `worn`, the other rows' real weapons and `copies`. All or nothing: a failure undoes the teams already made and throws. No settled row: throws `'Nothing to save.'`.

- [ ] **Step 1:** Failing tests on an outcome of the real search (Task 5's slow database; until Task 5 lands, rows made with `createTeamRunner` and `rowSeconds`): `'three teams, each against its boss'` (`appliedStygianPreset(database.teams.get(id)!)` gives the row's boss and the difficulty; `startsWithoutEnergy` true); `'the time Team optimize shows'`: for each saved team, `enemyFight(team, fight)!.seconds` (with `fight` from `fightTeamOf` on `evaluateTeamRotation(database, id, gender, teamOptCurrentSettings(…))`, `playedApplications` with `kqm: false` and `fightEvaluations`, as `useTeamFight` does) is within 2% of the row's `seconds`, for a modelled boss and for 1009061; `'nothing in two teams'` (location keys, real weapon and artifact ids, and each TC build's weapon counted against the owned copies); `'a failure on the third leaves the database as it was'` (`stored(database)`); `'a row not settled is not saved'` (two teams made).
- [ ] **Step 2:** Run: FAIL. Implement. Run it, `saveTeam` and `TEST_TIER=slow … saveTeam.slow`: PASS.
- [ ] **Step 3:** Commit `feat(bestTeams): the three teams saved, each with its boss`.

### Task 7: The results and the HP ÷ DPS tag

**Files:** Create `stygian/HpOverDpsTag.tsx`, `stygian/TrioResults.tsx`, `stygian/MainsPicker.tsx`, `stygian/mainsChoice.ts`, `stygian/timeText.ts`; tests `mainsChoice.test.ts`, `timeText.test.ts`, `TrioResults.test.tsx`; modify both `juanlab.json` (`bestTeams.stygian.*`).

**Interfaces:**
- Consumes: `types.ts`, `hpOverDps` (Task 2), `BestTeamRowItem`'s member parts, `RowMarks`.
- Produces: `HpOverDpsTag({ bossIds }: { bossIds: readonly number[] })`: the text `PS ÷ DPS` / `HP ÷ DPS` with its tooltip when any of them is `hpOverDps`, else nothing; `timeText(seconds: number | undefined): string` (`m:ss`, `—`); `overBy(seconds: number): number` (whole seconds over `BOSS_SECONDS`, 0 within); `defaultMains(built: readonly CharacterKey[], library: RotationLibrary): CharacterKey[]` (up to 6, highest library DPS first, one Traveler); `canSearchMains(mains: readonly CharacterKey[]): boolean` (3 to 6, one Traveler); `MainsPicker({ mains, characters, disabled, onChange })`; `TrioResults({ rows, total, running, interrupted, budgetCut, without, onSave, saved, onOpenTeam }: { rows: readonly TrioRow[]; total: number | undefined; running: boolean; interrupted?: boolean; budgetCut?: boolean; without?: readonly CharacterKey[]; onSave?: () => Promise<string[]>; saved?: readonly string[]; onOpenTeam?: (teamId: string) => void })`.

- [ ] **Step 1:** Failing tests: `timeText(92)` is `'1:32'`, `timeText(undefined)` `'—'`, `overBy(135)` 15; `defaultMains` keeps built characters only, sorted by library DPS, at most 6, one Traveler; `canSearchMains` false for 2 and for 7.
- [ ] **Step 2:** Failing `TrioResults.test.tsx` (English texts): boss 1009061's row has the text `HP ÷ DPS` beside its time, so has each of its alternatives, and so has the total; rows 1014061 and 1012063 have none; `'a total of modelled bosses has no tag'`; a time of 135 s says `15 s over`, one of 92 s `within 2:00`; a row with no team says there is none and the total is not shown; an estimate row says it is one; `'Save the 3 teams'` is disabled with its reason while any shown row is not settled, and while `running`; the always-shown line `An estimate, not a guarantee`; a row's adapted rotation and ER warnings as in "One team".
- [ ] **Step 3:** Run: FAIL. Implement. Run: PASS. `npx biome check libs/gi/page-team/src/TeamOptimize/bestTeams/stygian`.
- [ ] **Step 4:** Commit `feat(bestTeams): the three teams' results, HP ÷ DPS always marked`.

### Task 8: The mode in the dialog

**Files:** Create `stygian/StygianMode.tsx`, `stygian/useThreeTeams.ts`; modify `BestTeamsDialog.tsx` (mode selector; "One team" body as it is), `DialogShell.tsx` (`header?: ReactNode`), `CharacterPicker.tsx` (`onLock?`: absent, no lock control), `RollsSelect.tsx` (`plainMain?: boolean`: "Come il main" with no number), `prefs.ts` (`mode?: 'one' | 'stygian'`, `mains?: CharacterKey[]`, `difficulty?: StygianDifficultyKey`), `useBestTeams.ts` (`inTurn` exported), `BestTeamsButton.tsx` (`onSaveThree`: `saveThreeTeams` with the team names), both `juanlab.json`; tests `stygian/StygianMode.test.tsx`, the existing dialog tests unedited.

**Interfaces:**
- Consumes: `findThreeTeams`, `saveThreeTeams`, `seasonShown`, Task 7's parts, `useSearchData`, `inTurn` (exported from `useBestTeams.ts`).
- Produces: `useThreeTeams(): { state: { kind: 'idle' } | { kind: 'failed' } | { kind: 'running'; progress?: ThreeProgress; stopping?: boolean } | { kind: 'done'; outcome: ThreeOutcome }; start(choice: Pick<FindThreeTeamsArgs, 'mains' | 'pool' | 'bosses' | 'difficulty' | 'roll' | 'constellations'>, library: RotationLibrary | null): Promise<void>; stop(): void }` (one search at a time with "One team"'s, `inTurn`; closing cancels); `BestTeamsDialog` prop `onSaveThree?: (outcome: ThreeOutcome) => Promise<string[]>`. Both modes stay mounted; the one not shown renders nothing; the selector is disabled while either runs.

- [ ] **Step 1:** Failing `StygianMode.test.tsx` (`dialogTestKit.tsx`, `findThreeTeams` mocked, the date fixed at 2026-12-24): the selector `One team | Stygian Onslaught`; the season's three boss names, `HP ÷ DPS` beside the Glacial Wolf's and beside no other, before any search; `'between seasons the next one is shown as upcoming; with none, a message and no Search'`; with 2 mains Search is disabled and its reason shown; no lock control in the picker; "Come il main" shows no number; during the search the progress names the team and the Wolf's time has its tag; `'stopped'`: what was found stays, Save disabled; `'fewer than three usable mains'`: the outcome's `without` named, two rows shown; Save calls `onSaveThree` once and then offers to open the teams; switching to "One team" and back keeps both results; mode, mains and difficulty come back at the next opening.
- [ ] **Step 2:** Run: FAIL. Implement, reusing `CharacterPicker`, `RollsSelect`, `Field`, `Progress`. Run `npx vitest run src/TeamOptimize/bestTeams`: PASS, the "One team" tests as they were.
- [ ] **Step 3:** Commit `feat(bestTeams): three teams for Stygian Onslaught in the dialog`.

### Task 9: Texts and whole check

- [ ] **Step 1:** `README.md`: extend the existing "Trova i team migliori" entry. Both `juanlab.json`: an entry at the top of the `changelog`, as the earlier ones.
- [ ] **Step 2:** Run `npx vitest run src/TeamOptimize/bestTeams`, then `TEST_TIER=slow npx vitest run src/TeamOptimize/bestTeams`, typecheck, `npx biome check libs/gi/page-team`, `npx nx build frontend`. Expected: all pass. `git status`: nothing but this feature's files.
- [ ] **Step 3:** In Chromium at 1280 and 360 px, in Italian: search with 3 and with 6 mains at both difficulties, stop one midway, save, open each saved team and compare its time with the row's (2%); the `PS ÷ DPS` tag at every place of the Global Constraints; no console error, no overflow. Record the seconds of each search and its runs in the spec under **Durata**; over 520 s with 6 mains: lower `FIRST_LIMIT` or `SEED`, not the full runs.
- [ ] **Step 4:** Commit and push.
