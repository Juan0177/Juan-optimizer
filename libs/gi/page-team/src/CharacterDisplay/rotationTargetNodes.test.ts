import { teamOptArtValues } from '@genshin-optimizer/engine/optimizers/team'
import type { BuildTc, ICachedArtifact } from '@genshin-optimizer/gi/db'
import { initCharTC } from '@genshin-optimizer/gi/db'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  customRead,
  precompute,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import {
  buildDynValues,
  buildTcDynValues,
  evaluateBuilds,
  figuresAt,
  onTopOf,
  valuesAt,
} from './rotationTargetNodes'

const dyn = (key: string) => customRead(['dyn', key])
/** ATK% × (1 + CRIT DMG) + 0.15 per Gladiator's piece: a build's stats and its set read */
const formula = sum(
  prod(dyn('atk_'), sum(constant(1), dyn('critDMG_'))),
  prod(0.15, dyn('GladiatorsFinale'))
) as OptNode
const at = (node: OptNode, values: Record<string, number>) =>
  precompute([node], {}, (r) => r.path[1], 1)([{ values }] as never)[0]

const piece = (
  slotKey: ICachedArtifact['slotKey'],
  mainStatKey: ICachedArtifact['mainStatKey'],
  substats: ICachedArtifact['substats']
) =>
  ({
    id: slotKey,
    setKey: 'GladiatorsFinale',
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: '',
    lock: false,
    substats,
  }) as unknown as ICachedArtifact
const sub = (key: string, accurateValue: number) =>
  ({ key, value: accurateValue, accurateValue }) as never

describe('rotation target formulas', () => {
  const build = [
    piece('sands', 'atk_', [sub('critDMG_', 7.8), sub('def', 23)]),
    piece('circlet', 'critDMG_', [sub('atk_', 5.8)]),
  ]

  it("reads a build's stats and sets as the solvers do", () => {
    const values = buildDynValues(build)
    expect(values['atk_']).toBeCloseTo(getMainStatValue('atk_', 5, 20) + 0.058)
    expect(values['critDMG_']).toBeCloseTo(
      getMainStatValue('critDMG_', 5, 20) + 0.078
    )
    expect(values['GladiatorsFinale']).toBe(2)
    expect(values['def']).toBe(23)
  })

  it('evaluates each build as the whole build, compiled once', () => {
    const builds = [build, build.slice(0, 1), []]
    const values = evaluateBuilds(formula, builds)
    builds.forEach((arts, i) => {
      const sumOf: Record<string, number> = {}
      for (const art of arts)
        for (const [k, v] of Object.entries(teamOptArtValues(art, 0)))
          sumOf[k] = (sumOf[k] ?? 0) + v
      expect(values[i]).toBeCloseTo(at(formula, sumOf), 12)
    })
  })

  it("reads a target's figures at a build", () => {
    const values = buildDynValues(build)
    const [whole] = evaluateBuilds(formula, [build])
    expect(valuesAt([formula], values)[0]).toBeCloseTo(whole, 12)
    const member = prod(0.5, dyn('atk_')) as OptNode
    const figures = figuresAt(
      { team: formula, member, constraints: [] },
      values
    )
    expect(figures.team).toBeCloseTo(whole, 12)
    expect(figures.member).toBeCloseTo(0.5 * values['atk_'], 12)
  })

  it('adds stats on top of a build, its sets as they are', () => {
    const base = buildDynValues(build)
    const [shifted] = onTopOf([formula], base)
    const extra = { atk_: 0.1, critDMG_: 0.2 }
    expect(at(shifted, extra)).toBeCloseTo(
      at(formula, {
        ...base,
        atk_: base['atk_'] + 0.1,
        critDMG_: base['critDMG_'] + 0.2,
      }),
      12
    )
    // (the set's pieces stay the build's: nothing to add)
    expect(at(shifted, { GladiatorsFinale: 5 })).toBeCloseTo(at(shifted, {}))
  })

  it("reads a theorycraft build's stats and sets", () => {
    const buildTc: BuildTc = initCharTC('TheStringless')
    buildTc.artifact.slots.sands.statKey = 'atk_'
    buildTc.artifact.substats.stats.critRate_ = 6.6
    buildTc.artifact.sets = { GladiatorsFinale: 4 }
    const values = buildTcDynValues(buildTc)
    expect(values['critRate_']).toBeCloseTo(0.066)
    // (every slot's main stat: the default build has ATK% on more than the sands)
    const atkMains = Object.values(buildTc.artifact.slots)
      .filter(({ statKey }) => statKey === 'atk_')
      .reduce(
        (n, { rarity, level }) => n + getMainStatValue('atk_', rarity, level),
        0
      )
    expect(values['atk_']).toBeCloseTo(
      atkMains + (buildTc.artifact.substats.stats.atk_ ?? 0) / 100
    )
    expect(values['GladiatorsFinale']).toBe(4)
  })
})
