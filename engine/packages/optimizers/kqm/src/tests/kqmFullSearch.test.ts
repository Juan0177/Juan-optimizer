/** A full run settles on the members' contenders first, then goes on with all it may use */
import type { SimGear } from '@genshin-optimizer/engine/sim'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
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
async function runFull(fullSearch: boolean) {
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
    teamOpt: { ...teamOpt, kqm: { ...teamOpt.kqm!, fullSearch } },
    replay: ({ gear }: { gear: Partial<Record<string, SimGear>> }) => ({
      attacks: gear[ayaka]?.weapon ? worn : teamOpt.attacks,
      rotationTime: 20,
    }),
    inline: true,
    onEarly: (r) => early.push(r as KqmResult),
  }))!
  return { early, result }
}

describe('a full run', () => {
  it('finds a weapon that its first round left behind', async () => {
    const quick = await runFull(false)
    const full = await runFull(true)
    // (Elemental Mastery is worth nothing in the first play and all there is in the next ones)
    expect(quick.result.screenedOut?.[ayaka]?.weapons).toContainEqual(
      expect.objectContaining({ key: 'IronSting' })
    )
    expect(full.result.builds[ayaka]!.weapon.key).toBe('IronSting')
    expect(full.result.after.total).toBeGreaterThan(quick.result.after.total)
  }, 120_000)

  it('ranks every weapon at the end, its contenders alone until then', async () => {
    const { early, result } = await runFull(true)
    const ranked = (r: KqmResult) =>
      new Set(r.rankings[ayaka]!.weapons.map((o) => o.weapon.key))
    expect(result.screenedOut).toBeUndefined()
    expect(ranked(result)).toEqual(new Set(SWORDS))
    const [first] = early
    expect(ranked(first).size).toBeLessThan(SWORDS.length)
    expect(ranked(first).size + first.screenedOut![ayaka]!.weapons.length).toBe(
      SWORDS.length
    )
  }, 120_000)
})
