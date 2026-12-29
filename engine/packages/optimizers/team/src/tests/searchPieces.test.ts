import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { expect, it } from 'vitest'
import { readPieces } from '../searchPieces'
import { type Art, inventory, sets } from './searchProblems'

const columns = ['cd', 'hp', 'atk_', 'cr', 'dmg_', ...sets]
const read = (arts: Art[]) =>
  readPieces({ arts, values: (art) => (art as Art).stats }, (key) =>
    columns.indexOf(key)
  )

it('lists the pieces slot by slot, those of a set side by side', () => {
  const arts = inventory(3, 9)
  const { pieces, from, setKeys, sets: setsOf } = read(arts)
  expect(new Set(pieces)).toEqual(new Set(arts))
  expect(pieces).toHaveLength(arts.length)
  for (const [s, slotKey] of allArtifactSlotKeys.entries()) {
    const own = pieces.slice(from[s], from[s + 1])
    expect(own.map((art) => art!.slotKey)).toEqual(own.map(() => slotKey))
    const worn = own.map((art) => art!.setKey)
    const changes = worn.filter((set, i) => set !== worn[i - 1]).length
    expect(changes).toBe(new Set(worn).size)
  }
  expect(pieces.map((art) => art!.setKey)).toEqual(
    Array.from(setsOf, (set) => setKeys[set])
  )
})

it('has every stat of the pieces that a formula reads, and no other', () => {
  const { pieces, live, stats } = read(inventory(4, 9))
  // (a set's pieces are counted by the build, not added up as a stat)
  expect(Array.from(live, (column) => columns[column]).sort()).toEqual(
    ['atk_', 'cd', 'cr', 'dmg_', 'hp'].sort()
  )
  expect(stats).toHaveLength(live.length * pieces.length)
  for (const [j, column] of live.entries())
    for (const [i, art] of pieces.entries())
      expect(stats[j * pieces.length + i]).toBe(
        (art as Art).stats[columns[column]] ?? 0
      )
})

it('leaves an empty slot a piece without stats or set', () => {
  const { pieces, from, live, sets, stats } = read(
    inventory(5).filter(({ slotKey }) => slotKey !== 'sands')
  )
  const s = allArtifactSlotKeys.indexOf('sands')
  const at = from[s]
  expect(from[s + 1]).toBe(at + 1)
  expect(pieces[at]).toBeUndefined()
  expect(sets[at]).toBe(-1)
  for (const j of live.keys()) expect(stats[j * pieces.length + at]).toBe(0)
})
