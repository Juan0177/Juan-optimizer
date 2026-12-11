# Reference team database

`teams.json` is the source for fixed builds, writer rotations, guide links and benchmark values. The initial batch covers the requested Stellar, Lunar, Varka and Lohen teams plus three past-meta lineups from 2024–25. Character keys follow the optimizer, where Tsaritsa is `Anastasya`, Bina is `Columbina`, and Mizuki is `YumemizukiMizuki`.

## Review a team in Stellar Optimizer

Import `dist/reference-teams.good.json` through **Settings → Database** on an empty slot, then make that slot current. Team loadouts use the included theorycraft builds. Each team description lists its sources and available comparisons. Open the rotation writer to see the repeating sequence and any separate opener. The backup is generated from the source database.

To rebuild the backup and run the regression suite from the repository root:

```sh
mkdir -p dist
REFERENCE_TEAMS_GOOD="$PWD/dist/reference-teams.good.json" TEST_TIER=slow \
  node_modules/.bin/vitest run --config libs/gi/ui/vitest.config.mts referenceTeams.slow.test.ts
```

Set `REFERENCE_TEAMS_REPORT` to an absolute file path to capture fresh replay values, action timings, cooldown stalls, and simulator notes while reviewing changes.

## Reading the data

- `members` points to fixed builds in `builds`, with the carry first. Characters and weapons are Lv. 90. Base talents are 10/10/10. Constellations follow the optimizer’s defaults. Standard-banner 5★ characters use C2, limited 5★ characters in the free constellation selector use C1, other limited 5★ characters use C0, and 4★ characters use C6. The Cryo Traveler uses the fixture’s explicit C2. Builds use +20 5★ artifacts and two fixed substat rolls per stat plus 20 distributed rolls.
- `rotation` is the repeating writer sequence. `opener` is the one-time setup. `cycles` is the number of gameplay cycles in a written repeat when that repeat alternates actions.
- `replay` is the optimizer's fixed-build result for one freezeable Lv. 100 target with 10% resistance and 12-frame swaps. The writer counts the last two repeats after warm-up. Times are per gameplay cycle. Planned Bursts are assumed available. Realized DPS depends on meeting ER, executing the rotation, and enemy mechanics.
- `guideSeconds` and `published` are guide or calculator results under the source's own assumptions. `published.source` is the zero-based index in the team's source list. These values provide context for the local result.
- `native` gives a same-build calculation under `nativeReference`. These runs use four complete repeats, a target radius of 2 at distance 2.4, and ignore Burst energy. The suite requires both local DPS and duration to be within 5% of the recorded native result.

Rows without a special status use published rotation guidance. `adapted` identifies a support substitution or a rotation assembled from guide material. `estimated` identifies a guide rotation running on an approximate kit. `provisional` covers pre-release entries and review candidates, including the Tsaritsa support substitutions and on-field Swirl. Adapted and estimated rows get rotation checks and an informational DPS reading. Provisional rows get structural replay checks and export with their written rotations ready to review.

The tests exercise the writer and damage evaluator with the recorded builds, check that the intended reactions occur, and verify that GOOD export and import preserve the teams. The suite caps forced cooldown stalls at 0.25s per action and 0.25s on average per gameplay cycle. The intended Mizuki Dreamdrifter field time is a written action window. Rows with `replay.checkDps` also use a 5% local regression tolerance. When reviewing a legitimate damage or timing change, rerun the replay and update the corresponding source row after checking the change against its assumptions.
