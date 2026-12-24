import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { KqmMains } from './pieces.js'
import type { PieceRoom } from './rollRoom.js'
import { mostTogether, mostWithin, RollRoom } from './rollRoom.js'
import type { KqmStandard } from './standards.js'
import { kqmTier } from './standards.js'
import type { PieceSpec } from './tierPacking.js'
import {
  createTierPacker,
  pieceSpecs,
  pieceSplit,
  SUBSTAT_INDEX,
} from './tierPacking.js'

let state = 11
const random = () => (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
const upTo = (n: number) => Math.floor(random() * (n + 1))
const shuffled = (n: number) =>
  Array.from({ length: n }, (_, k) => ({ k, at: random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ k }) => k)

const standards: KqmStandard[] = ['casual', 'good', 'great', 'top', 'perfect']
const mains: KqmMains[] = [
  { sands: 'atk_', goblet: 'pyro_dmg_', circlet: 'critRate_' },
  { sands: 'enerRech_', goblet: 'eleMas', circlet: 'critDMG_' },
  { sands: 'hp_', goblet: 'hp_', circlet: 'hp_' },
]
const wantedOf: SubstatKey[][] = [
  ['critRate_', 'critDMG_'],
  ['critRate_', 'critDMG_', 'atk_', 'enerRech_'],
  ['critRate_', 'critDMG_', 'atk_', 'atk', 'enerRech_', 'eleMas'],
]
const cases = standards.flatMap((standard) =>
  mains.flatMap((main) =>
    wantedOf.map((wanted) => ({ standard, main, wanted }))
  )
)

const roomOf = (spec: PieceSpec, wanted: readonly SubstatKey[]): PieceRoom => {
  const here = wanted.filter((key) => spec.eligible.includes(key))
  const { minLines, rolls } = pieceSplit(spec, here.length)
  return {
    eligible: here.reduce((bits, key) => bits | (1 << wanted.indexOf(key)), 0),
    lines: minLines,
    rolls,
  }
}

/** Five pieces of a tier, and what they have room for */
function piecesOf({ standard, main, wanted }: (typeof cases)[number]) {
  const specs = pieceSpecs({}, main, {}, kqmTier(standard)!, new Set(wanted))
  const held = specs.map((spec) => roomOf(spec, wanted))
  return {
    specs,
    most: mostTogether(held, wanted.length),
    packer: createTierPacker(
      specs,
      wanted.map((key) => SUBSTAT_INDEX[key])
    ),
  }
}
const sumOf = (counts: ArrayLike<number>, set: number) =>
  Array.from(counts).reduce((sum, n, k) => sum + ((set >> k) & 1 ? n : 0), 0)

describe('the rolls five pieces have room for', () => {
  it('no pieces hold more of any set of substats', () => {
    let held = 0
    for (const one of cases) {
      const { most, packer } = piecesOf(one)
      const n = one.wanted.length
      expect(most[most.length - 1]).toBe(packer.totalRolls)
      for (let tried = 0; tried < 300; tried++) {
        const counts = new Int32Array(n)
        for (const k of shuffled(n).slice(1))
          counts[k] = upTo(packer.maxRolls[k])
        const last = counts.indexOf(0)
        const left = packer.totalRolls - sumOf(counts, most.length - 1)
        if (last < 0 || left < 0) continue
        counts[last] += left
        if (!packer.isPackable(counts)) continue
        held++
        expect(most.every((m, set) => sumOf(counts, set) <= m)).toBe(true)
      }
    }
    expect(held).toBeGreaterThan(1000)
  })

  it('pieces hold as many, whichever substats come first', () => {
    for (const one of cases) {
      const { most, packer } = piecesOf(one)
      const n = one.wanted.length
      for (let tried = 0; tried < 20; tried++) {
        const room = new RollRoom(most)
        const counts = new Int32Array(n)
        let set = 0
        for (const k of shuffled(n)) {
          counts[k] = room.of(k)
          room.add(k, counts[k])
          set |= 1 << k
          expect(sumOf(counts, set)).toBe(most[set])
        }
        expect(packer.isPackable(counts)).toBe(true)
      }
    }
  })

  it('what is left, as rolls are placed and exchanged', () => {
    for (const one of cases) {
      const { most } = piecesOf(one)
      const n = one.wanted.length
      const counts = new Int32Array(n)
      const room = new RollRoom(most)
      for (const k of shuffled(n)) {
        counts[k] = upTo(room.of(k))
        room.add(k, counts[k])
      }
      const after = RollRoom.after(most, counts)
      const fits = (to: number, from: number, rolls: number) => {
        const moved = Int32Array.from(counts)
        moved[to] += rolls
        if (from >= 0) moved[from] -= rolls
        return most.every((m, set) => sumOf(moved, set) <= m)
      }
      for (let to = 0; to < n; to++)
        for (let from = -1; from < n; from++) {
          if (from === to) continue
          const rolls = room.of(to, from)
          expect(after.of(to, from)).toBe(rolls)
          expect(fits(to, from, rolls)).toBe(true)
          expect(fits(to, from, rolls + 1)).toBe(false)
        }
    }
  })

  it('what Custom’s limits leave: each layout within them, less what it must have', () => {
    let held = 0
    let none = 0
    for (const one of cases) {
      const { most, packer, specs } = piecesOf(one)
      const n = one.wanted.length
      for (let tried = 0; tried < 12; tried++) {
        const lo = Array.from({ length: n }, () => (upTo(2) ? 0 : upTo(6)))
        const hi = lo.map((least) => (upTo(1) ? 99 : least + upTo(6)))
        const bounded = createTierPacker(specs, packer.statIndices, { lo, hi })
        const within = mostWithin(most, lo, hi)
        if (!within) none++
        for (let again = 0; again < 60; again++) {
          const counts = Int32Array.from(lo)
          for (const k of shuffled(n).slice(1))
            counts[k] += upTo(Math.min(hi[k], packer.maxRolls[k]) - lo[k])
          const last = upTo(n - 1)
          counts[last] += packer.totalRolls - sumOf(counts, most.length - 1)
          if (counts[last] < 0 || !bounded.isPackable(counts)) continue
          held++
          expect(within).toBeDefined()
          const free = counts.map((rolls, k) => rolls - lo[k])
          expect(within!.every((m, set) => sumOf(free, set) <= m)).toBe(true)
        }
      }
    }
    expect(held).toBeGreaterThan(500)
    expect(none).toBeGreaterThan(20)
  })

  it('rolls of pieces of two rarities, by what each is worth', () => {
    const small = { fourStarSets: ['Instructor'] }
    for (const { standard, main, wanted } of cases)
      for (const pieces of [2, 4]) {
        const specs = pieceSpecs(
          { Instructor: pieces },
          pieces === 4 ? { ...main, off: 'goblet' } : main,
          small,
          kqmTier(standard)!,
          new Set(wanted)
        )
        const held = specs.map((spec) => ({
          ...roomOf(spec, wanted),
          worth: spec.scale === 1 ? 5 : 4,
        }))
        const most = mostTogether(held, wanted.length)
        for (let tried = 0; tried < 40; tried++) {
          const counts = new Int32Array(wanted.length)
          for (const { eligible, lines, rolls, worth } of held) {
            const own = shuffled(wanted.length).filter(
              (k) => (eligible >> k) & 1
            )
            const on = own.slice(0, Math.max(lines, 1))
            on.forEach((k) => {
              counts[k] += worth
            })
            for (let left = rolls - on.length; left > 0; left--)
              counts[on[upTo(on.length - 1)]] += worth
          }
          expect(sumOf(counts, most.length - 1)).toBe(most[most.length - 1])
          expect(most.every((m, set) => sumOf(counts, set) <= m)).toBe(true)
        }
      }
  })
})
