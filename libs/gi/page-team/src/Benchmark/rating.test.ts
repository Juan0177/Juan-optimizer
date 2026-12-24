import type {
  ArtifactSlotKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { ratingTiers } from '@genshin-optimizer/gi/ui'
import { describe, expect, it } from 'vitest'
import { artifactGear, rateGear, ratePiece, rollsOver, tcGear } from './rating'

/** One average roll of each, as shown */
const roll = { critRate_: 3.31, critDMG_: 6.62, atk_: 4.96, eleMas: 19.82 }
const counting = (
  keys: SubstatKey[],
  limits: Partial<Record<SubstatKey, number>> = {}
) => ({ keys, limits })
const crit = counting(['critRate_', 'critDMG_', 'atk_'])

const piece = (
  slotKey: ArtifactSlotKey,
  mainStatKey: MainStatKey,
  rolls: Partial<Record<keyof typeof roll | 'def_', number>>,
  rarity: 4 | 5 = 5
) => ({
  slotKey,
  mainStatKey,
  rarity,
  substats: Object.entries(rolls).map(([key, n]) => ({
    key: key as SubstatKey,
    accurateValue: n * (roll[key as keyof typeof roll] ?? 6.2),
  })),
})
const round = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, v]) => [key, Math.round(v * 10) / 10])
  )

describe('artifacts rated by their useful rolls', () => {
  it('counts the stats that count, against what each standard has with five pieces', () => {
    const { rolls, byStat, standards, equipped, level } = rateGear(
      artifactGear([
        piece('flower', 'hp', { critRate_: 3, eleMas: 1, def_: 3 }),
      ]),
      counting(['critRate_', 'critDMG_', 'eleMas'])
    )
    expect(rolls).toBeCloseTo(4, 1)
    expect(byStat.map(({ key }) => key)).toEqual([
      'critRate_',
      'eleMas',
      'critDMG_',
    ])
    expect(equipped).toBe(1)
    expect(level).toBe(0)
    expect(standards).toEqual({
      kqms: 26,
      casual: 20,
      good: 31,
      great: 36,
      top: 40,
    })
  })

  it('has 45 useful rolls in Top once four stats count', () => {
    expect(
      rateGear({ slots: {}, stats: {} }, counting([...crit.keys, 'eleMas']))
        .standards
    ).toEqual({ kqms: 28, casual: 20, good: 31, great: 36, top: 45 })
  })

  it('leaves out a stat that is the main stat, and what a 4★ piece lacks', () => {
    const { standards } = rateGear(
      artifactGear([piece('sands', 'eleMas', {}, 4)]),
      counting(['eleMas'])
    )
    expect(round(standards)).toEqual({
      kqms: 9.6,
      casual: 12,
      good: 17,
      great: 21,
      top: 24,
    })
  })

  it('reaches a tier as its rolls are shown', () => {
    const five = (each: number) =>
      rateGear(
        artifactGear(
          allArtifactSlotKeys.map((slotKey) =>
            piece(slotKey, slotKey === 'plume' ? 'atk' : 'hp', {
              critRate_: each,
            })
          )
        ),
        crit
      ).level
    expect(five(3.98)).toBe(0)
    expect(five(4)).toBe(1)
    expect(five(6.2)).toBe(2)
    expect(five(7.18)).toBe(2)
    expect(five(7.2)).toBe(3)
    expect(five(8)).toBe(ratingTiers.length)
  })

  it('says how far from a standard its rolls are, as both are shown', () => {
    expect(rollsOver(32, 32.02)).toBe(0)
    expect(rollsOver(31.96, 32.04)).toBe(0)
    expect(rollsOver(32, 36)).toBe(-4)
    expect(rollsOver(32.14, 31)).toBe(1.1)
  })

  it('rates a piece against an even share of each tier', () => {
    const level = (rolls: number, rarity: 4 | 5 = 5) =>
      ratePiece(piece('goblet', 'pyro_dmg_', { atk_: rolls }, rarity), crit)
        .level
    expect([3.9, 4, 6.2, 7.2, 8].map((rolls) => level(rolls))).toEqual([
      0, 1, 2, 3, 4,
    ])
    // (a 4★ piece has fewer and smaller rolls, and is held to that)
    expect(level(3.2, 4)).toBe(1)
    // (nothing counts that it could have as a substat)
    expect(
      ratePiece(piece('sands', 'eleMas', { atk_: 5 }), counting(['eleMas']))
    ).toEqual({ rolls: 0, level: 0 })
  })

  it('counts a stat only a requirement needs as far as it needs it, in the standards too', () => {
    // (2 of its 5 rolls)
    const useful = counting([...crit.keys, 'eleMas'], { eleMas: 39.64 })
    const gear = artifactGear(
      allArtifactSlotKeys.map((slotKey) =>
        piece(slotKey, slotKey === 'plume' ? 'atk' : 'hp', {
          critRate_: 3,
          eleMas: 1,
        })
      )
    )
    const { rolls, byStat, standards } = rateGear(gear, useful)
    expect(rolls).toBeCloseTo(17, 1)
    expect(byStat[1].rolls).toBeCloseTo(2, 1)
    expect(round(standards)).toEqual({
      kqms: 28,
      casual: 20,
      good: 31,
      great: 36,
      top: 42,
    })
    expect(
      ratePiece(piece('goblet', 'pyro_dmg_', { eleMas: 5 }), useful).rolls
    ).toBeCloseTo(2, 1)
  })

  it('rates a theorycraft build by its substats in total, one of typed-in stats not at all', () => {
    const slots = Object.fromEntries(
      allArtifactSlotKeys.map((slotKey) => [
        slotKey,
        { statKey: slotKey === 'flower' ? 'hp' : 'atk', rarity: 5, level: 20 },
      ])
    )
    const buildTc = {
      artifact: { slots, substats: { stats: { critRate_: 33.1, atk_: 49.6 } } },
    } as unknown as Parameters<typeof tcGear>[0]
    const { rolls, equipped, level } = rateGear(tcGear(buildTc)!, crit)
    expect(rolls).toBeCloseTo(20, 1)
    expect(equipped).toBe(5)
    expect(level).toBe(1)
    expect(tcGear({ ...buildTc, directStats: {} as never })).toBeUndefined()
  })
})
