/**
 * juanlab: how long the two stages of "Find the best teams" take on a team, and how far the short
 * run's DPS is from the full one's: BEST_TEAMS_TIMING=<runs of each, averaged>
 * (inline, without workers: an upper bound of the browser's times)
 */
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import {
  parseFrameData,
  parseTiming,
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, MainStatKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import type { KqmRunArgs } from '../kqmTypes'
import type { PlayedTeam } from './playedTeams'
import { setup as teamSetup, teams } from './playedTeams'

/** The run profiles of `libs/gi/page-team/src/TeamOptimize/bestTeams/searchSizes.ts` */
const ESTIMATE_RUN = { maxRounds: 1, skipRankings: true, keepWorkers: true }
const FULL_RUN = { keepWorkers: true }

const RUNS = Number(process.env['BEST_TEAMS_TIMING'] ?? 0)

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** `team` as the search sets it up, `own` wearing real gear: runs it with a profile */
function searched(team: PlayedTeam, own: CharacterKey[]) {
  const { database, teamId, weapons, builds, played } = teamSetup(team)
  for (const key of own) {
    const location = charKeyToLocCharKey(key)
    database.weapons.new({ ...weapons[key], location })
    const mains: MainStatKey[] = [
      'hp',
      'atk',
      'enerRech_',
      `${getCharEle(key)}_dmg_`,
      'critRate_',
    ]
    const [set] = Object.keys(builds[key].sets) as ['NoblesseOblige']
    allArtifactSlotKeys.forEach((slotKey, i) =>
      database.arts.new({
        setKey: set,
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey: mains[i],
        location,
        lock: false,
        substats: [
          { key: 'critDMG_', value: 20.2 },
          { key: 'atk_', value: 9.9 },
          { key: 'hp_', value: 9.9 },
          { key: 'eleMas', value: 40 },
        ],
      })
    )
  }
  const members = teamOptMembers(database, teamId)
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    onField: team.members[0],
    attacks: played(team.members[0]),
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 9,
      energyRecharge: {},
      energySource: 'calculator',
      energyCalculator: defaultEnergyCalculator(team.members),
      standard: { rolls: 28 },
    },
  }
  return async (profile: Partial<KqmRunArgs>) => {
    // (a new player per run, as the search has one per team: nothing kept between the times)
    const replay = writtenKqmReplay({
      database,
      teamId,
      members,
      gender: 'F',
      names: team.members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      teamOpt,
      text: team.text,
      opener: '',
      timing: parseTiming(null),
      frameData: parseFrameData(null),
    })
    const start = performance.now()
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own,
      replay,
      ...profile,
    })
    const seconds = (performance.now() - start) / 1000
    if (!result?.played) throw new Error('The rotation was not played.')
    const { exactTime, rotationTime } = result.played
    return {
      seconds,
      dps: result.after.total / (exactTime ?? rotationTime!),
      result,
    }
  }
}

describe.skipIf(!RUNS)('the time of a search’s runs', () => {
  it('a short run ranks a team within 10% of its full run', async () => {
    const mixes = [
      {
        mix: 'main TC, three own',
        ownOf: ([, ...rest]: CharacterKey[]) => rest,
      },
      { mix: 'main own, three TC', ownOf: ([main]: CharacterKey[]) => [main] },
    ]
    // (the first run compiles the engine's code: not counted)
    await searched(
      teams[0],
      mixes[1].ownOf(teams[0].members)
    )({
      ...ESTIMATE_RUN,
      from: {},
    })
    const ratios: Record<string, number> = {}
    for (const { mix, ownOf } of mixes) {
      const estimates: number[] = []
      const fulls: number[] = []
      for (const team of teams.slice(0, 3)) {
        const own = ownOf(team.members)
        const run = searched(team, own)
        const times: [number[], number[], number[]] = [[], [], []]
        let dps: number[] = []
        let short: string[] = []
        for (let i = 0; i < RUNS; i++) {
          const cold = await run({ ...ESTIMATE_RUN, from: {} })
          const from = Object.fromEntries(
            Object.entries(cold.result.builds).filter(
              ([ck]) => !own.includes(ck as CharacterKey)
            )
          )
          const cached = await run({ ...ESTIMATE_RUN, from })
          const full = await run(FULL_RUN)
          const all = [cold, cached, full]
          all.forEach(({ seconds }, j) => times[j].push(seconds))
          dps = all.map((r) => r.dps)
          short = all.map(
            ({ result }) =>
              Object.entries(result.after.unmet)
                .filter(([, unmet]) => unmet?.length)
                .map(([ck]) => ck)
                .join('+') || 'none'
          )
        }
        const [cold, cached, full] = times.map(mean)
        estimates.push(cold, cached)
        fulls.push(full)
        ratios[`${mix}, ${team.name}, from nothing`] = dps[0] / dps[2]
        ratios[`${mix}, ${team.name}, from its builds`] = dps[1] / dps[2]
        console.log(
          `${mix} | ${team.name} | estimate ${cold.toFixed(2)} s, from its builds ${cached.toFixed(2)} s, full ${full.toFixed(2)} s | DPS ${dps.map((d) => d.toFixed(0)).join(' / ')} | estimate/full ${(dps[0] / dps[2]).toFixed(4)}, ${(dps[1] / dps[2]).toFixed(4)} | short of ER ${short.join(' / ')} | each ${JSON.stringify(times.map((t) => t.map((s) => +s.toFixed(2))))}`
        )
      }
      console.log(
        `${mix} | mean estimate ${mean(estimates).toFixed(2)} s, mean full ${mean(fulls).toFixed(2)} s`
      )
    }
    for (const [run, ratio] of Object.entries(ratios))
      expect.soft(ratio, run).toBeGreaterThan(0.9)
  })
})
