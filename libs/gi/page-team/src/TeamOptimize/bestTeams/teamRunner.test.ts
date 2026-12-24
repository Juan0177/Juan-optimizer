// juanlab: find the best teams, one team's run under more than one setting
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SearchSetting } from './candidateTeam'
import { searchSnapshot } from './candidateTeam'
import { bossEnemy, seasonShown } from './stygian/season'
import type { Candidate, RunOutcome } from './teamRunner'
import { createTeamRunner } from './teamRunner'
import { mocked, resultOf, searchCase, text } from './testRuns'

const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const lance = { key: 'FavoniusLance', refinement: 3 } as const

let lanceId: string
let base: SearchSetting
let candidate: Candidate

beforeEach(() => {
  const { database, args } = searchCase()
  // (Zhongli has no real build, and may hold the user's lances)
  database.chars.getWithInitWeapon('Zhongli')
  const spare = { level: 90, ascension: 6, location: '', lock: false } as const
  lanceId = database.weapons.new({ ...spare, ...lance })
  database.weapons.new({ ...spare, key: 'BlackTassel', refinement: 1 })
  const snapshot = searchSnapshot(database, '', false)
  base = {
    snapshot,
    work: snapshot.clone() as ArtCharDatabase,
    openTeamId: '',
    kqmTab: false,
    standard: args.standard,
    gender: args.gender,
    i18n: args.i18n,
  }
  candidate = {
    members,
    score: 1,
    rotation: {
      kind: 'library',
      text: text('HuTao', members.slice(1)),
      opener: '',
    },
  }
})

/** A runner without a clock; every run of its gives Zhongli a build with the lance */
function runnerCase() {
  const run = mocked(async (a) => {
    const result = resultOf(a, 100)
    result.builds.Zhongli!.weapon = { ...lance }
    return result
  })
  const runner = createTeamRunner({
    run,
    isCancelled: () => false,
    isOpen: () => false,
  })
  /** The builds the last run was started from */
  const from = () => run.mock.lastCall![0].from
  return { run, runner, from }
}

function rowOf(outcome: RunOutcome) {
  if (outcome.kind !== 'row') throw new Error(`No row: ${outcome.kind}`)
  return outcome
}

describe('a team run under several settings', () => {
  it('two enemies: a team of its own for each, against its own enemy', async () => {
    const { run, runner } = runnerCase()
    const enemies = seasonShown('2026-12-24')!
      .bosses.slice(0, 2)
      .map((boss) => bossEnemy(boss, 'dire'))
    expect(enemies[0]!.enemyPreset).not.toBe(enemies[1]!.enemyPreset)
    const ids: string[] = []
    for (const enemy of enemies) {
      const { team } = rowOf(
        await runner.calculate({ ...base, enemy }, candidate, 'estimate')
      )
      ids.push(team.teamId)
      const [ran] = run.mock.lastCall!
      expect(ran.teamId).toBe(team.teamId)
      expect(ran.teamOpt.kqm!.enemy).toMatchObject(enemy)
    }
    expect(ids[0]).not.toBe(ids[1])
    // (both still there at the end: the second did not touch the first)
    enemies.forEach((enemy, i) => {
      expect(base.work.teams.get(ids[i]!)).toMatchObject(enemy)
      expect(
        teamOptMembers(base.work, ids[i]!).map((m) => m.characterKey)
      ).toEqual(members)
    })
  })

  it('a build found starts the runs of another setting, unless its weapon is taken there', async () => {
    const { runner, from } = runnerCase()
    rowOf(await runner.calculate(base, candidate, 'estimate'))
    expect(from()).toEqual({})
    rowOf(await runner.calculate({ ...base }, candidate, 'estimate'))
    expect(from()!.Zhongli!.weapon).toEqual(lance)
    const taken = new Set([lanceId])
    rowOf(await runner.calculate({ ...base, taken }, candidate, 'estimate'))
    expect(from()).toEqual({})
  })

  it('two standards share no build', async () => {
    const { runner, from } = runnerCase()
    rowOf(await runner.calculate(base, candidate, 'estimate'))
    const great: SearchSetting = { ...base, standard: kqmStandardOf('great') }
    rowOf(await runner.calculate(great, candidate, 'estimate'))
    expect(from()).toEqual({})
    // (each finds its own again)
    rowOf(await runner.calculate({ ...base }, candidate, 'estimate'))
    expect(from()!.Zhongli!.standard).toEqual(base.standard)
    rowOf(await runner.calculate({ ...great }, candidate, 'estimate'))
    expect(from()!.Zhongli!.standard).toEqual(great.standard)
  })

  it('the same setting and candidate: set up once for the estimate and the full run', async () => {
    const { run, runner } = runnerCase()
    const before = base.work.teams.keys.length
    const estimate = rowOf(await runner.calculate(base, candidate, 'estimate'))
    const full = rowOf(await runner.calculate(base, candidate, 'full'))
    expect([estimate.row.stage, full.row.stage]).toEqual(['estimate', 'full'])
    expect(full.team).toBe(estimate.team)
    expect(run.mock.calls.map(([a]) => a.teamId)).toEqual(
      Array(2).fill(estimate.team.teamId)
    )
    expect(base.work.teams.keys).toHaveLength(before + 1)
  })
})
