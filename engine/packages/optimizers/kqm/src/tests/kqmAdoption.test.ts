import type { SimGear } from '@genshin-optimizer/engine/sim'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { createKqmBuilder } from '../kqmBuild'
import type { KqmBuilders, KqmResult } from '../kqmTypes'
import { kqmWeapons } from '../kqmWeapons'
import { ayaka, setup, shenhe } from './kqmTestTeam'

/** Ayaka's share of her hits with each weapon and 4-piece set (another play for each) */
type Played = Partial<Record<WeaponKey, Record<string, number>>>

const only = (ck: CharacterKey, keys: WeaponKey[]) =>
  kqmWeapons(ck, undefined, { all: true })
    .map((w) => w.key)
    .filter((key) => !keys.includes(key))

/** A run where the hits depend on the gear, with the team at the end of every pass */
async function runPlayed(
  {
    database,
    teamId,
    teamOpt,
  }: Pick<ReturnType<typeof setup>, 'database' | 'teamId'> & {
    teamOpt: TeamOpt
  },
  played: Played,
  other: number,
  /** Its problems built, and its plays made, while it goes on (as workers do) */
  builders?: KqmBuilders
) {
  const passes: KqmResult[] = []
  const replay = ({ gear }: { gear: Partial<Record<string, SimGear>> }) => {
    const worn = gear[ayaka]
    const set = Object.keys(worn?.sets ?? {}).find((k) => worn!.sets![k] === 4)
    const share = played[worn?.weapon as WeaponKey]?.[set ?? ''] ?? other
    const sets = new Set(Object.values(played).flatMap((s) => Object.keys(s)))
    return {
      // (what it asked of her gear: each weapon and set that plays another way)
      gearAnswers: {
        [ayaka]: Object.fromEntries([
          ...Object.keys(played).map((key) => [key, key === worn?.weapon]),
          ...[...sets].map((key) => [`${key}#4`, key === set]),
        ]),
      },
      attacks: {
        ...teamOpt.attacks,
        [ayaka]: teamOpt.attacks[ayaka]!.map((attack) => ({
          ...attack,
          hits: attack.hits * share,
        })),
      },
      rotationTime: 20,
    }
  }
  const result = (await optimizeTeamKqm({
    database,
    teamId,
    gender: 'F',
    teamOpt,
    replay: builders ? async (input) => replay(input) : replay,
    ...(builders ? { builders } : { inline: true }),
    onEarly: (early) => passes.push(early as KqmResult),
  }))!
  return { result, passes }
}

/** Problems built in this thread, given back as a worker's are */
const builders: KqmBuilders = {
  prepare: () => undefined,
  builder: (database) => {
    const build = createKqmBuilder(database)
    return { build: async (setup, settings) => build(setup, settings) }
  },
  release: () => undefined,
}

describe.each([
  ['in this thread', undefined],
  ['with problems built and rotations played meanwhile', builders],
] as const)('the better builds a pass takes after the rounds, %s', (_, own) => {
  it('goes back from one that loses on its own play, and tries the others', async () => {
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm!.excludedWeapons = [
      ...only(ayaka, [
        'AmenomaKageuchi',
        'AthameArtis',
        'MistsplitterReforged',
        'SacrificialSword',
      ]),
      ...only(shenhe, ['FracturedHalo']),
    ]
    const { result, passes } = await runPlayed(
      { database, teamId, teamOpt },
      {
        AmenomaKageuchi: { BlizzardStrayer: 0.85, EmblemOfSeveredFate: 0.88 },
        AthameArtis: { BlizzardStrayer: 0.91 },
        MistsplitterReforged: { BlizzardStrayer: 0.64 },
        SacrificialSword: { BlizzardStrayer: 1, EmblemOfSeveredFate: 0.92 },
      },
      0.8,
      own
    )
    // (Sacrificial with Emblem looks better on Mistsplitter's play and loses on its own: taken
    // again every pass, it left Athame Artis, the best sword, untried)
    expect(result.builds[ayaka]!.weapon.key).toBe('AthameArtis')
    const totals = [...passes, result].map((r) => r.after.total)
    expect(totals).toEqual([...totals].sort((a, b) => a - b))
    // (the final figures are those shown before the last looks)
    expect(result.after).toBe(passes.at(-1)!.after)
  }, 120_000)

  it('tries a better weapon short of Energy Recharge with every set', async () => {
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm!.energyRecharge = { [ayaka]: 213, [shenhe]: 100 }
    teamOpt.kqm!.excludedWeapons = [
      ...only(ayaka, [
        'AmenomaKageuchi',
        'FavoniusSword',
        'SacrificialSword',
        'SplendorOfTranquilWaters',
      ]),
      ...only(shenhe, ['PrimordialJadeWingedSpear']),
    ]
    teamOpt.attacks[ayaka] = [
      { path: ['burst', 'cutting'], hits: 15, hitMode: 'avgHit' },
      { path: ['skill', 'press'], hits: 10, hitMode: 'avgHit' },
    ]
    const { result } = await runPlayed(
      { database, teamId, teamOpt },
      {
        AmenomaKageuchi: { BlizzardStrayer: 0.93 },
        FavoniusSword: { BlizzardStrayer: 0.92 },
        SacrificialSword: {
          BlizzardStrayer: 0.89,
          EmblemOfSeveredFate: 0.92,
          PreludeOfTheKingfisherCanopy: 0.96,
        },
        SplendorOfTranquilWaters: {
          EmblemOfSeveredFate: 0.95,
          PreludeOfTheKingfisherCanopy: 0.71,
        },
      },
      0.9,
      own
    )
    // (with the Favonius holder's own set it can't reach 213%: Emblem makes it up)
    const { weapon, sets } = result.builds[ayaka]!
    expect(weapon.key).toBe('SplendorOfTranquilWaters')
    expect(sets).toEqual({ EmblemOfSeveredFate: 4 })
    expect(result.after.unmet).toEqual({})
    expect(result.energyRecharge[ayaka]!.value).toBeGreaterThanOrEqual(213)
  }, 120_000)
})
