import { SandboxStorage } from '@genshin-optimizer/common/database'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactRarity,
  ArtifactSetKey,
  ArtifactSlotKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
} from '@genshin-optimizer/gi/consts'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharDataBundle } from '@genshin-optimizer/gi/sheets'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { getBuildTcArtifactData } from '@genshin-optimizer/gi/wr'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { buildTcCardGear, makeBuildCardData, tcPieces } from './buildCardData'

/** i18next as English: each text's default, its values filled in; a name: its key */
const t = ((key: string, opts?: string | Record<string, unknown>) => {
  if (typeof opts === 'string') return opts
  let out = String(opts?.['defaultValue'] ?? key.split(':').pop())
  for (const [k, v] of Object.entries(opts ?? {}))
    out = out.replaceAll(`{{${k}}}`, String(v))
  return out
}) as unknown as TFunction

/** Arlecchino's build in an exported team, as a team import converts it (no inventory records) */
const IMPORTED = {
  name: 'Equipped(Converted)',
  description: 'Converted from Equipped',
  characterKey: 'Arlecchino',
  weapon: { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1 },
  artifact: {
    slots: {
      flower: { level: 20, rarity: 5, statKey: 'hp' },
      plume: { level: 20, rarity: 5, statKey: 'atk' },
      sands: { level: 20, rarity: 5, statKey: 'atk_' },
      goblet: { level: 20, rarity: 5, statKey: 'pyro_dmg_' },
      circlet: { level: 20, rarity: 5, statKey: 'critRate_' },
    },
    substats: {
      type: 'max',
      stats: {
        hp: 0,
        hp_: 18.65,
        atk: 19.45,
        atk_: 9.91,
        def: 0,
        def_: 20.41,
        eleMas: 228.46,
        enerRech_: 4.53,
        critRate_: 36.56,
        critDMG_: 68.39,
      },
      rarity: 5,
    },
    sets: { GladiatorsFinale: 4 },
  },
  origin: 'import',
}

/** The card of a theorycraft build as Team optimize's Team card makes it */
function cardOf(build: Partial<BuildTc>) {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.chars.set('Arlecchino', {
    key: 'Arlecchino',
    level: 90,
    ascension: 6,
    constellation: 0,
    talent: { auto: 9, skill: 9, burst: 9 },
  })
  const buildTc = database.buildTcs.get(database.buildTcs.new(build as never))!
  // (its calculation data as a team's: its weapon no inventory record, its pieces summed)
  const bundle = getCharDataBundle(
    database,
    false,
    0,
    {
      key: 'Arlecchino',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
      infusionAura: '',
      customMultiTargets: [],
      conditional: { resonance: {}, reaction: {} },
      bonusStats: {},
      enemyOverride: {},
      hitMode: 'avgHit',
      reaction: undefined,
    },
    { ...buildTc.weapon, id: 'invalid', location: 'Arlecchino', lock: false },
    getBuildTcArtifactData(buildTc)
  )!
  const data = uiDataForTeam({ Arlecchino: bundle.data }, 'F', 'Arlecchino')
    .Arlecchino!.target
  return makeBuildCardData(
    data,
    {
      database,
      gender: 'F',
      t,
      rollColors: ['1', '2', '3', '4', '5', '6'],
      rvKeys: [...allSubstatKeys],
    },
    buildTcCardGear(buildTc)
  )!
}

/**
 * A browser audit: an imported team's Team card said "Empty" for Arlecchino's weapon and all five
 * artifacts, while the result and the team sheet showed Staff of Homa R1 and Gladiator's Finale
 */
describe('the build card of a theorycraft build', () => {
  it('shows its weapon, sets and pieces, and says its pieces’ substats are not known', () => {
    const card = cardOf(IMPORTED as Partial<BuildTc>)
    expect(card.weapon).toMatchObject({
      name: 'StaffOfHoma',
      rarity: 5,
      level: '90/90',
      refinement: 1,
      main: { key: 'atk', value: '608' },
      sub: { key: 'critDMG_', value: '66.2%' },
    })
    // (its numbers as in the game: 21,424)
    expect(card.stats.find(({ key }) => key === 'hp')?.value).toMatch(
      /^\d{2},\d{3}$/
    )
    expect(card.sets.map(({ name, pieces }) => [name, pieces])).toEqual([
      ['GladiatorsFinale', '4-piece'],
    ])
    expect(card.piecesUnknown).toBeUndefined()
    expect(
      card.artifacts.map((a) => a && [a.setName, a.level, a.main.key])
    ).toEqual([
      ['GladiatorsFinale', 20, 'hp'],
      ['GladiatorsFinale', 20, 'atk'],
      ['GladiatorsFinale', 20, 'atk_'],
      ['GladiatorsFinale', 20, 'pyro_dmg_'],
      ['GladiatorsFinale', 20, 'critRate_'],
    ])
    expect(card.artifacts.every((a) => a?.subsUnknown && !a.subs.length)).toBe(
      true
    )
    // (the build's sums: its main stats and its substats; a 5★ +20 CRIT Rate circlet is 31.1%)
    const totals = Object.fromEntries(
      card.artifactTotals.map(({ key, value }) => [key, value])
    )
    expect(totals['critRate_']).toBe('67.7%')
    expect(totals['eleMas']).toBe('228')
    expect(card.cv).toBeCloseTo(2 * (36.56 + 31.1) + 68.39, 6)
    // (each substat's sum over a 5★ roll's most, as Roll Value counts a piece's)
    expect(card.rv).toBeCloseTo(3739.9, 1)
  })

  it('says pieces typed in as stat totals are not known, rather than empty', () => {
    const card = cardOf({
      ...(IMPORTED as Partial<BuildTc>),
      directStats: {
        totals: { atk: 3680, enerRech_: 104.5 },
        adjustments: { atk: 1200 },
      },
    })
    expect(card.weapon?.name).toBe('StaffOfHoma')
    expect(card.sets.map(({ name }) => name)).toEqual(['GladiatorsFinale'])
    expect(card.piecesUnknown).toBe(true)
    expect(card.artifacts).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect(card.labels.unknownPiece).toBe('Not known')
  })
})

describe('which set each piece of a theorycraft build is shown with', () => {
  const setsOf = (
    sets: Partial<Record<ArtifactSetKey, 1 | 2 | 4>>,
    rarity: Partial<Record<ArtifactSlotKey, ArtifactRarity>> = {},
    empty?: ArtifactSlotKey
  ) => {
    const { slots, substats } = IMPORTED.artifact as BuildTc['artifact']
    const pieces = tcPieces({
      sets,
      substats,
      slots: Object.fromEntries(
        allArtifactSlotKeys.map((slotKey) => [
          slotKey,
          {
            ...slots[slotKey],
            rarity: rarity[slotKey] ?? 5,
            ...(slotKey === empty && { isEmpty: true }),
          },
        ])
      ) as BuildTc['artifact']['slots'],
    })
    return allArtifactSlotKeys.map((slotKey) => pieces[slotKey]?.setKey)
  }
  const four = { flower: 4, plume: 4, sands: 4, goblet: 4, circlet: 4 } as const

  it('gives a 5★ set all five pieces, two sets two each and the fifth to the first', () => {
    const G = 'GladiatorsFinale'
    const N = 'NoblesseOblige'
    expect(setsOf({ [G]: 4 })).toEqual([G, G, G, G, G])
    expect(setsOf({ [G]: 2, [N]: 2 })).toEqual([G, G, N, N, G])
  })

  it.each([
    'sands',
    'goblet',
    'circlet',
  ] as const)('gives the 5★ %s beside four pieces of a 4★ set no set', (off) => {
    expect(setsOf({ Instructor: 4 }, { ...four, [off]: 5 })).toEqual(
      allArtifactSlotKeys.map((slotKey) =>
        slotKey === off ? undefined : 'Instructor'
      )
    )
  })

  it('gives a 4★ set beside a 5★ one the 4★ pieces, in either order', () => {
    const N = 'NoblesseOblige'
    const rarity = { flower: 4, plume: 4 } as const
    const shown = ['TheExile', 'TheExile', N, N, N]
    expect(setsOf({ TheExile: 2, [N]: 2 }, rarity)).toEqual(shown)
    expect(setsOf({ [N]: 2, TheExile: 2 }, rarity)).toEqual(shown)
  })

  it('shows a set’s pieces at a rarity it does not have too, where they were typed in so', () => {
    const I = 'Instructor'
    expect(setsOf({ [I]: 4 })).toEqual([I, I, I, I, undefined])
    expect(setsOf({ [I]: 4 }, four)).toEqual([I, I, I, I, I])
  })

  it('shows no piece in an empty slot', () => {
    const G = 'GladiatorsFinale'
    expect(setsOf({ [G]: 4 }, {}, 'plume')).toEqual([G, undefined, G, G, G])
  })

  it('gives a set of circlets alone the circlet', () => {
    const G = 'GladiatorsFinale'
    const P = 'PrayersForDestiny'
    expect(setsOf({ [P]: 1, [G]: 4 })).toEqual([G, G, G, G, P])
    expect(setsOf({ [P]: 1, [G]: 2 }, { circlet: 4 })).toEqual([G, G, G, G, P])
  })

  it('draws the piece without a set as its slot on the build card', () => {
    const slots = IMPORTED.artifact.slots
    const card = cardOf({
      ...(IMPORTED as Partial<BuildTc>),
      artifact: {
        ...IMPORTED.artifact,
        slots: Object.fromEntries(
          Object.entries(slots).map(([slotKey, slot]) => [
            slotKey,
            slotKey === 'goblet' ? slot : { ...slot, rarity: 4, level: 16 },
          ])
        ),
        sets: { Instructor: 4 },
      } as BuildTc['artifact'],
    })
    const [flower, , , goblet] = card.artifacts
    expect(flower).toMatchObject({ setName: 'Instructor', rarity: 4 })
    expect(goblet).toMatchObject({ setName: '', rarity: 5, level: 20 })
    expect(goblet!.icon).toBe(imgAssets.slot.goblet)
  })
})
