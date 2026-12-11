import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { expect } from 'vitest'
import type { KqmMains, KqmMainValues, KqmSets } from '../kqm/pieces.js'
import type { KqmStandard } from '../kqm/standards.js'
import { kqmTier } from '../kqm/standards.js'
import {
  createTierPacker,
  pieceSpecs,
  SUBSTAT_INDEX,
} from '../kqm/tierPacking.js'

export const MAIN_VALUES: KqmMainValues = {
  hp: 4780,
  atk: 311,
  hp_: 0.466,
  atk_: 0.466,
  def_: 0.583,
  eleMas: 186.5,
  enerRech_: 0.518,
  critRate_: 0.311,
  critDMG_: 0.622,
  electro_dmg_: 0.466,
  pyro_dmg_: 0.466,
  fourStarSets: ['Instructor', 'TheExile'],
  fourStarMains: {
    hp: 3571,
    atk: 232,
    hp_: 0.348,
    atk_: 0.348,
    def_: 0.435,
    eleMas: 139.3,
    enerRech_: 0.387,
    critRate_: 0.232,
    critDMG_: 0.464,
    electro_dmg_: 0.348,
    pyro_dmg_: 0.348,
  },
}

/**
 * Each count of `subs`' rolls one piece can have. Custom: every piece the game makes (4 different
 * lines of the stats besides its main one, its upgrades on any of them) with exactly `wanted` rolls
 * on `subs`. A named tier: its split (`lines` wanted lines, `ups` upgrades on them).
 */
function pieceCounts(
  eligible: readonly SubstatKey[],
  subs: readonly SubstatKey[],
  game: { ups: number; wanted: number } | { lines: number; ups: number }
): Int32Array[] {
  const out = new Map<string, Int32Array>()
  const cur = new Int32Array(subs.length)
  const add = (k: SubstatKey, n: number) => {
    const at = subs.indexOf(k)
    if (at >= 0) cur[at] += n
  }
  const keep = () => {
    if ('wanted' in game && cur.reduce((a, x) => a + x, 0) !== game.wanted)
      return
    out.set(cur.join(','), new Int32Array(cur))
  }
  const picked: SubstatKey[] = []
  const spread = (at: number, left: number) => {
    if (at === picked.length - 1) {
      add(picked[at], 1 + left)
      keep()
      add(picked[at], -1 - left)
      return
    }
    for (let u = 0; u <= left; u++) {
      add(picked[at], 1 + u)
      spread(at + 1, left - u)
      add(picked[at], -1 - u)
    }
  }
  const from =
    'wanted' in game ? eligible : eligible.filter((k) => subs.includes(k))
  const lines = 'wanted' in game ? 4 : Math.min(game.lines, from.length)
  const choose = (start: number) => {
    if (picked.length === lines) {
      if (lines) spread(0, game.ups)
      else keep()
      return
    }
    for (let p = start; p < from.length; p++) {
      picked.push(from[p])
      choose(p + 1)
      picked.pop()
    }
  }
  choose(0)
  return [...out.values()]
}

const PACKER_CASES: [SubstatKey[], KqmMains, KqmSets][] = [
  [
    ['eleMas', 'critRate_', 'critDMG_', 'enerRech_'],
    { sands: 'eleMas', goblet: 'eleMas', circlet: 'critRate_' },
    {},
  ],
  [
    ['atk', 'atk_', 'critRate_', 'critDMG_'],
    { sands: 'atk_', goblet: 'pyro_dmg_', circlet: 'critDMG_' },
    {},
  ],
  [
    ['eleMas', 'critRate_', 'critDMG_', 'atk_'],
    { sands: 'eleMas', goblet: 'eleMas', circlet: 'eleMas' },
    { Instructor: 2 },
  ],
]

/** Cheap standards for every run; the rest, seconds each, in the slow tier */
const FAST_STANDARDS: KqmStandard[] = [
  10,
  { rolls: 40, liners: 3 },
  'casual',
  'good',
]
const SLOW_STANDARDS: KqmStandard[] = [
  20,
  31,
  35,
  40,
  45,
  { rolls: 33, liners: 3 },
]

const casesOf = (standards: KqmStandard[]) =>
  PACKER_CASES.flatMap(([subs, mains, sets]) =>
    standards.map((std) => ({
      name: `${subs.join(' ')} on ${Object.values(mains).join('/')}${
        Object.keys(sets).length ? ` with ${JSON.stringify(sets)}` : ''
      }, standard ${JSON.stringify(std)}`,
      subs,
      mains,
      sets,
      std,
    }))
  )

export const PACKER_FAST_CASES = casesOf(FAST_STANDARDS)
export const PACKER_SLOW_CASES = casesOf(SLOW_STANDARDS)

/**
 * The tier packer says a count of rolls fits exactly when some layout of the game's pieces holds
 * it (every layout enumerated), and the layout it builds holds that count in legal pieces
 */
export function expectPackerMatchesLayouts({
  subs,
  mains,
  sets,
  std,
}: (typeof PACKER_FAST_CASES)[number]) {
  const label = JSON.stringify({ subs, mains, sets, std })
  const indices = subs.map((k) => SUBSTAT_INDEX[k])
  const tier = kqmTier(std)!
  const specs = pieceSpecs(sets, mains, MAIN_VALUES, tier, new Set(subs))
  const packer = createTierPacker(specs, indices)
  const perPiece = specs.map((spec, i) => {
    const ups = spec.wantedUps + spec.randomUps
    const share = tier.pieces?.[i] ?? tier
    // (its share of the wanted rolls, or what its lines on the wanted stats it can have hold)
    const wantedHere = spec.eligible.filter((k) => subs.includes(k)).length
    const wanted = Math.min(
      share.lines + Math.min(share.ups, ups),
      wantedHere ? wantedHere + ups : 0
    )
    return pieceCounts(
      spec.eligible,
      subs,
      tier.free ? { ups, wanted } : { lines: spec.lines, ups: spec.wantedUps }
    )
  })
  let sums = new Map<string, Int32Array>([
    [subs.map(() => 0).join(','), new Int32Array(subs.length)],
  ])
  for (const vecs of perPiece) {
    const next = new Map<string, Int32Array>()
    for (const a of sums.values())
      for (const v of vecs) {
        const t = a.map((x, k) => x + v[k])
        next.set(t.join(','), t)
      }
    sums = next
  }

  let found = 0
  const probe = new Int32Array(subs.length)
  const checkAll = (k: number, rem: number) => {
    if (k === subs.length - 1) {
      probe[k] = rem
      const truth = sums.has(probe.join(','))
      expect(packer.isPackable(probe), `${label} ${probe}`).toBe(truth)
      if (!truth) return
      found++
      const layout = packer.buildLayout(probe)
      const got = new Int32Array(subs.length)
      layout.forEach((piece, i) => {
        const spec = specs[i]
        const pieceUps = spec.wantedUps + spec.randomUps
        const ups = Object.values(piece.ups).reduce((a, x) => a + (x ?? 0), 0)
        expect(new Set(piece.lines).size).toBe(piece.lines.length)
        for (const k of piece.lines) expect(spec.eligible).toContain(k)
        for (const k of Object.keys(piece.ups)) expect(piece.lines).toContain(k)
        expect(ups).toBeLessThanOrEqual(pieceUps)
        // (4 wanted lines take every upgrade)
        if (piece.lines.length === 4) expect(ups).toBe(pieceUps)
        for (const k of piece.lines)
          got[subs.indexOf(k)] += 1 + (piece.ups[k] ?? 0)
      })
      expect(Array.from(got), label).toEqual(Array.from(probe))
      return
    }
    for (let v = 0; v <= Math.min(rem, packer.maxRolls[k]); v++) {
      probe[k] = v
      checkAll(k + 1, rem - v)
    }
  }
  for (const t of sums.values())
    expect(
      t.reduce((a, x) => a + x, 0),
      label
    ).toBe(packer.totalRolls)
  checkAll(0, packer.totalRolls)
  expect(found, label).toBe(sums.size)
}
