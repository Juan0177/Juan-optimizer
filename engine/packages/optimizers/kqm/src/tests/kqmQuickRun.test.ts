import type { ArtifactSetKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { kqmSets } from '../kqmArtifacts'
import { kqmQuickRun } from '../kqmQuickRun'
import type { KqmOption } from '../kqmTypes'
import { KQM_WEAPON_LIST } from '../kqmWeapons'
import { setup } from './kqmTestTeam'

describe('a quick run', () => {
  const option = (
    total: number,
    own: { weapon?: WeaponKey; sets?: ArtifactSetKey[]; unmet?: boolean } = {}
  ): KqmOption => {
    const { weapon = 'MistsplitterReforged', sets = [], unmet = false } = own
    return {
      total,
      unmet,
      weapon: { key: weapon, refinement: 1 },
      sets: Object.fromEntries(sets.map((s) => [s, sets.length > 1 ? 2 : 4])),
      mains: { sands: 'atk_', goblet: 'cryo_dmg_', circlet: 'critDMG_' },
      rolls: {},
    }
  }
  const limitsOf = (weapons: KqmOption[], sets: KqmOption[]) =>
    kqmQuickRun({
      builds: { KamisatoAyaka: option(1) },
      rankings: { KamisatoAyaka: { weapons, sets } },
    })!.spaceLimits!.KamisatoAyaka

  it('chooses from the best few weapons and sets of the last full one', () => {
    const weapons = [
      option(5, { weapon: 'BlackcliffLongsword' }),
      option(9, { weapon: 'AmenomaKageuchi' }),
      option(7, { weapon: 'TheBlackSword' }),
      // (one that lacks what it needs comes last, one shown beside another never)
      option(10, { weapon: 'MistsplitterReforged', unmet: true }),
      { ...option(8, { weapon: 'AmenomaKageuchi' }), compare: true as const },
      option(6, { weapon: 'FavoniusSword' }),
    ]
    const sets = [
      option(3, { sets: ['GladiatorsFinale'] }),
      option(9, { sets: ['BlizzardStrayer'] }),
      option(8, { sets: ['BlizzardStrayer', 'GladiatorsFinale'] }),
      option(7, { sets: ['NoblesseOblige'] }),
    ]
    expect(limitsOf(weapons, sets)).toEqual({
      weapons: [
        'AmenomaKageuchi',
        'TheBlackSword',
        'FavoniusSword',
        'BlackcliffLongsword',
      ].map((key) => ({ key, refinement: 1 })),
      four: ['BlizzardStrayer', 'NoblesseOblige', 'GladiatorsFinale'],
      two: ['BlizzardStrayer', 'GladiatorsFinale'],
      keepTeamSets: true,
    })
  })

  /** A team with little to choose from: `without` this weapon too */
  const small = (without?: WeaponKey) => {
    const { database, teamId, teamOpt } = setup()
    const weapons = ['AmenomaKageuchi', 'TheBlackSword', 'FavoniusLance']
    teamOpt.kqm!.weaponList = KQM_WEAPON_LIST
    teamOpt.kqm!.excludedWeapons = allWeaponKeys.filter(
      (key) => !weapons.includes(key) || key === without
    )
    teamOpt.kqm!.excludedSets = kqmSets().filter(
      (key) => !['BlizzardStrayer', 'NoblesseOblige'].includes(key)
    )
    return { database, teamId, teamOpt, gender: 'F' as const }
  }

  it('finds what a full one does where that chooses the same', async () => {
    const args = small()
    const found = (await optimizeTeamKqm(args))!
    const few = kqmQuickRun(found)!
    expect(few.atLeast).toEqual(found.builds)
    // (another rotation: more of Ayaka's Skill)
    const attacks = structuredClone(args.teamOpt.attacks)
    attacks.KamisatoAyaka![1].hits = 9
    const other = { ...args, teamOpt: { ...args.teamOpt, attacks } }
    const quick = (await optimizeTeamKqm({ ...other, ...few }))!
    const full = (await optimizeTeamKqm(other))!
    expect(quick.after.total / full.after.total).toBeCloseTo(1, 2)
    expect(quick.after.total).toBeGreaterThan(found.after.total)
    expect(quick.rankings).toEqual({})
    // (a quick one after it chooses from the same)
    expect(kqmQuickRun(quick)).toBeUndefined()
    const { builds } = quick
    expect(kqmQuickRun(quick, few)).toEqual({ ...few, atLeast: builds })
  })

  it('and a full one end with the builds they know where they find none better', async () => {
    const args = small()
    const full = (await optimizeTeamKqm(args))!
    const known = { ...args, atLeast: full.builds }
    // (without rounds they find nothing)
    const [quick, ranked] = await Promise.all(
      [true, false].map((skipRankings) =>
        optimizeTeamKqm({ ...known, skipRankings, maxRounds: 0 })
      )
    )
    for (const run of [quick!, ranked!]) {
      expect(run.builds).toEqual(full.builds)
      expect(run.after.total).toBeCloseTo(full.after.total, 5)
    }
    expect(quick!.rankings).toEqual({})
    const { weapon } = full.builds.KamisatoAyaka!
    expect(ranked!.rankings.KamisatoAyaka!.weapons[0].weapon).toEqual(weapon)
    // (worse ones change nothing)
    const worse = (await optimizeTeamKqm(small(weapon.key)))!
    expect(worse.after.total).toBeLessThan(full.after.total)
    const own = (await optimizeTeamKqm({ ...args, atLeast: worse.builds }))!
    expect(own.builds).toEqual(full.builds)
    expect(own.after.total).toBe(full.after.total)
  })
})
