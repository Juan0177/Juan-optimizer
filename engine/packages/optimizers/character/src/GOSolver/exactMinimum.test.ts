import { objKeyMap } from '@genshin-optimizer/common/util'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  dynRead,
  prod,
  statFilterToNumNode,
  sum,
} from '@genshin-optimizer/gi/wr'
import { solveLocal } from './local.js'
import { preprocess } from './preprocess.js'

/** ER of a 5★ sands and of its substat rolls, in millionths: whole numbers add up without rounding */
const SANDS = 518_000
const ROLLS = [45_327, 51_802, 58_277, 64_752]
const BASE = 1_200_000

const energyRecharge = {
  ...sum(constant(0), dynRead('er')),
  info: { unit: '%' },
} as NumNode
const damage = prod(dynRead('atk'), sum(1, dynRead('cr')))

/** Repeatable random numbers */
function randomFrom(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    return state / 2 ** 32
  }
}

function inventory(random: () => number) {
  const pick = (list: number[]) => list[Math.floor(random() * list.length)]
  return objKeyMap(allArtifactSlotKeys, (slot) =>
    Array.from({ length: 4 }, (_, i) => ({
      id: `${slot}${i}`,
      er:
        (slot === 'sands' && random() < 0.5 ? SANDS : 0) +
        (random() < 0.7 ? pick(ROLLS) + pick(ROLLS) : 0),
      atk: Math.round(random() * 40),
      cr: random() * 0.1,
    }))
  )
}
type Pieces = ReturnType<typeof inventory>['flower']

it('finds the best build when the minimum is exactly what one build has', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const random = randomFrom(seed)
    const pieces = inventory(random)
    const builds = allArtifactSlotKeys
      .reduce<Pieces[]>(
        (all, slot) =>
          all.flatMap((build) =>
            pieces[slot].map((piece) => [...build, piece])
          ),
        [[]]
      )
      .map((build) => ({
        er: build.reduce((total, { er }) => total + er, BASE),
        damage:
          (100 + build.reduce((total, { atk }) => total + atk, 0)) *
          (1 + build.reduce((total, { cr }) => total + cr, 0.05)),
      }))
    // (half of the time the most these pieces give: one build alone meets it)
    const minimum =
      seed % 2
        ? Math.max(...builds.map(({ er }) => er))
        : builds[Math.floor(random() * builds.length)].er
    const best = Math.max(
      ...builds.filter(({ er }) => er >= minimum).map((build) => build.damage)
    )

    const constraints = statFilterToNumNode(
      { display: { basic: { enerRech_: energyRecharge } } } as unknown as Data,
      {
        '["basic","enerRech_"]': [{ value: minimum / 10_000, disabled: false }],
      }
    ).map(({ value, minimum: min }) => ({ value, min }))
    const setup = preprocess({
      arts: {
        base: { er: BASE / 1e6, atk: 100, cr: 0.05 },
        values: objKeyMap(allArtifactSlotKeys, (slot) =>
          pieces[slot].map(({ id, er, atk, cr }) => ({
            id,
            set: 'EmblemOfSeveredFate' as const,
            values: { er: er / 1e6, atk, cr },
          }))
        ),
      },
      optimizationTarget: damage,
      constraints: constraints as Parameters<
        typeof preprocess
      >[0]['constraints'],
      topN: 1,
      exclusion: {},
    })
    expect(solveLocal(setup, {}).builds[0]?.value, `seed ${seed}`).toBeCloseTo(
      best,
      9
    )
  }
})
