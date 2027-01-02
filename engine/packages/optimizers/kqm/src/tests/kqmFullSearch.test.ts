/** A run settles on the members' contenders first, then goes on with all it may use */
import type { SimGear } from '@genshin-optimizer/engine/sim'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { kqmRuleConditionals } from '../kqmTeam'
import type { KqmResult } from '../kqmTypes'
import { ayaka, setup, shenhe } from './kqmTestTeam'

/** Swords for CRIT and ATK, and one for Elemental Mastery */
const SWORDS: WeaponKey[] = [
  'AmenomaKageuchi',
  'BlackcliffLongsword',
  'FinaleOfTheDeep',
  'HaranGeppakuFutsu',
  'IronSting',
  'MistsplitterReforged',
  'PrimordialJadeCutter',
  'SkywardBlade',
  'SummitShaper',
  'TheBlackSword',
  'WolfFang',
]

/** A run whose first play, without gear, has other hits than those with a build on */
async function runMisled() {
  const { database, teamId, teamOpt } = setup()
  teamOpt.kqm!.lockedWeapons = {
    [ayaka]: SWORDS.map((key) => ({ key })),
    [shenhe]: [{ key: 'FracturedHalo' }],
  }
  const worn: TeamOpt['attacks'] = {
    ...teamOpt.attacks,
    [ayaka]: [
      { path: ['reaction', 'superconduct'], hits: 400, hitMode: 'avgHit' },
    ],
  }
  const early: KqmResult[] = []
  const result = (await optimizeTeamKqm({
    database,
    teamId,
    gender: 'F',
    teamOpt,
    replay: ({ gear }: { gear: Partial<Record<string, SimGear>> }) => ({
      attacks: gear[ayaka]?.weapon ? worn : teamOpt.attacks,
      rotationTime: 20,
    }),
    inline: true,
    onEarly: (r) => early.push(r as KqmResult),
  }))!
  return { early, result }
}

const ranked = (r: KqmResult) =>
  new Set(r.rankings[ayaka]!.weapons.map((o) => o.weapon.key))

describe('a run', () => {
  it('starts from the effects its own attacks turn on, whatever attacks it was given', async () => {
    const { database, teamId, teamOpt } = setup()
    const own = teamOpt.attacks
    const first: unknown[] = []
    await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt: { ...teamOpt, attacks: {} },
      maxRounds: 1,
      skipRankings: true,
      inline: true,
      replay: ({ gear, overrides }) => {
        if (!gear[ayaka]?.weapon) first.push(overrides.extraConditionals)
        return { attacks: own, rotationTime: 20 }
      },
    })
    const effectsOf = (attacks: TeamOpt['attacks']) =>
      Object.fromEntries(
        Object.entries(
          kqmRuleConditionals(database, teamId, { attacks, rotationTime: 20 })
        ).map(([key, rules]) => [key, rules.conditional])
      )
    expect(effectsOf(own)).not.toEqual(effectsOf({}))
    expect(first).toEqual([effectsOf({}), effectsOf(own)])
  })

  it('finds a weapon that its first round left behind', async () => {
    const { early, result } = await runMisled()
    // (Elemental Mastery is worth nothing in the first play and all there is in the next ones)
    expect(ranked(early[0])).not.toContain('IronSting')
    expect(result.builds[ayaka]!.weapon.key).toBe('IronSting')
    expect(result.after.total).toBeGreaterThan(early[0].after.total)
  }, 120_000)

  it('ranks every weapon at the end, its contenders alone until then', async () => {
    const { early, result } = await runMisled()
    expect(ranked(result)).toEqual(new Set(SWORDS))
    expect(ranked(early[0]).size).toBeLessThan(SWORDS.length)
  }, 120_000)
})
