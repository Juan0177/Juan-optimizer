import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  enemyFight,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { TeamLinkTeamJson } from '.'
import {
  createTeamFromLink,
  enemyInBrief,
  fightInBrief,
  readTeamLink,
  rotationInBrief,
  teamLinkTiming,
} from '.'

const WAVEBINDER = 1013061

const read = (team: Partial<TeamLinkTeamJson>) => {
  const [{ team: found, problems }] = readTeamLink({
    format: 'stellar-team',
    version: 1,
    teams: [{ members: [{ character: 'HuTao' }], ...team }],
  }).teams
  return { team: found!, problems }
}

const saved = (team: Partial<TeamLinkTeamJson>) => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const id = createTeamFromLink(database, read(team).team, {
    buildName: 'Link',
  })
  return database.teams.get(id)!
}

describe('the fight of a team link', () => {
  it('is any other fight where nothing is said of it', () => {
    const { team, problems } = read({})
    expect(problems).toEqual([])
    expect(team.enemy).toBeUndefined()
    expect(team.energy).toBeUndefined()
    const { teamOpt } = saved({})
    expect(teamOpt!.energyCalculator).toBeUndefined()
    expect(teamOpt!.kqm!.energyCalculator).toBeUndefined()
  })

  it('takes a Stygian boss: its RES, level and HP, no particles and an empty start, on both tabs', () => {
    const team = saved({ enemy: { stygianBoss: WAVEBINDER } })
    for (const { enemy, tab } of [
      { enemy: team, tab: team.teamOpt! },
      { enemy: team.teamOpt!.kqm!.enemy!, tab: team.teamOpt!.kqm! },
    ]) {
      expect(enemy.enemyPreset).toBe(`stygian:${WAVEBINDER}:regular`)
      expect(enemy.enemyOverride).toMatchObject({
        enemyLevel: 110,
        hydro_enemyRes_: 70,
        electro_enemyRes_: -10,
      })
      expect(startsWithoutEnergy(enemy)).toBe(true)
      expect(tab.energyCalculator!.enemyParticles).toBe(0)
      expect(tab.energyCalculator!.members.HuTao).toBeDefined()
      const dps = { pyro: 1_000_000 }
      const res = {} as never
      expect(
        enemyFight(enemy, { dps, baseRes: res, effRes: res })
      ).toBeDefined()
    }
    expect(
      saved({ enemy: { stygianBoss: WAVEBINDER, difficulty: 'fearless' } })
        .enemyOverride.enemyLevel
    ).toBe(105)
  })

  it('takes the Stygian mode against any enemy, and each of its settings by itself', () => {
    const stygian = saved({ fight: { mode: 'stygian' } })
    expect(startsWithoutEnergy(stygian)).toBe(true)
    expect(stygian.teamOpt!.energyCalculator!.enemyParticles).toBe(0)
    expect(stygian.enemyOverride).toMatchObject({
      enemyLevel: 100,
      pyro_enemyRes_: 10,
    })

    const full = saved({ fight: { mode: 'stygian', startingEnergy: 'full' } })
    expect(startsWithoutEnergy(full)).toBe(false)
    expect(full.teamOpt!.energyCalculator!.enemyParticles).toBe(0)

    const own = saved({
      enemy: { stygianBoss: WAVEBINDER },
      fight: {
        mode: 'abyss',
        enemyParticles: 4,
        clearTime: 60,
        particleLuck: 'worst',
        startingHp: { HuTao: 40 },
        hitsTaken: 3,
      },
    })
    expect(startsWithoutEnergy(own)).toBe(false)
    expect(own.teamOpt!.energyCalculator).toMatchObject({
      enemyParticles: 4,
      clearTime: 60,
      rng: 'worst',
    })
    expect(own.fightSettings).toEqual({
      fullEnergy: true,
      startHp: { HuTao: 40 },
      hitsTaken: 3,
    })
  })

  it('says what it does not know, and goes on without it', () => {
    const { team, problems } = read({
      enemy: { stygianBoss: 7, difficulty: 'dire' },
      fight: {
        mode: 'tower',
        startingHp: { Bennett: 50 },
        ...({ luck: 1 } as object),
      },
    })
    expect(problems.map(({ code, at }) => [code, at])).toEqual([
      ['choice', 'teams[0].enemy.stygianBoss'],
      ['unused', 'teams[0].fight.luck'],
      ['choice', 'teams[0].fight.mode'],
      ['unused', 'teams[0].fight.startingHp.Bennett'],
    ])
    expect(team.enemy!.enemyPreset).toBeUndefined()
    expect(team.energy).toBeUndefined()
    expect(
      read({ enemy: { stygianBoss: WAVEBINDER, phase: 'hat' } }).problems
    ).toMatchObject([{ code: 'choice', used: 'regular' }])
  })

  it('takes every buff the site offers', () => {
    const buffs = { team: { all_dmg_: 20 }, HuTao: { charged_dmg_: 30 } }
    const { team, problems } = read({ buffs })
    expect(problems).toEqual([])
    expect(team.buffs).toEqual(buffs)
  })

  it.each<[string, Partial<TeamLinkTeamJson>]>([
    ['a boss', { enemy: { stygianBoss: WAVEBINDER } }],
    [
      'a boss at another phase, with particles',
      {
        enemy: {
          stygianBoss: WAVEBINDER,
          difficulty: 'fearless',
          phase: 'shielded',
        },
        fight: { mode: 'abyss', startingEnergy: 'empty' },
      },
    ],
    ['the Stygian mode', { fight: { mode: 'stygian' } }],
    [
      'the Stygian mode with Energy',
      { fight: { mode: 'stygian', startingEnergy: 'full' } },
    ],
    [
      'settings of its own',
      {
        enemy: { level: 95, defenseReduction: 20, hp: 5_000_000 },
        fight: {
          enemyParticles: 3,
          clearTime: 45,
          particleLuck: 'average',
          startingEnergy: 'empty',
          startingHp: { HuTao: 30 },
          wardSeconds: 12.5,
          summonDefeated: false,
          blastShield: 'other',
        },
      },
    ],
  ])('tells a saved team’s fight as it was read: %s', (_, json) => {
    const team = saved(json)
    const again = saved({
      enemy: enemyInBrief(team),
      ...(fightInBrief(team, team.teamOpt!.energyCalculator) && {
        fight: fightInBrief(team, team.teamOpt!.energyCalculator),
      }),
    })
    for (const key of [
      'enemyOverride',
      'enemyPreset',
      'enemyHp',
      'fightSettings',
    ] as const)
      expect(again[key]).toEqual(team[key])
    expect(again.teamOpt!.energyCalculator).toEqual(
      team.teamOpt!.energyCalculator
    )
  })

  it('tells nothing of a fight as any other', () => {
    const team = saved({ enemy: { level: 90 } })
    expect(fightInBrief(team, team.teamOpt!.energyCalculator)).toBeUndefined()
  })

  it('plays the rotation as it says, and tells it again', () => {
    const rotation = {
      text: 'Hu Tao E N1C',
      ping: 40,
      rotations: 2,
      countOpener: true,
      playerSkill: 'casual' as const,
    }
    const timing = teamLinkTiming(read({ rotation }).team.rotation!)
    expect(timing).toEqual({
      edits: {},
      pingMs: 40,
      swapFrames: 5,
      rotations: 2,
      countOpener: true,
      playerSkill: 'casual',
    })
    expect(
      rotationInBrief({
        text: rotation.text,
        opener: '',
        timing: JSON.stringify(timing),
      })
    ).toEqual(rotation)
  })
})
