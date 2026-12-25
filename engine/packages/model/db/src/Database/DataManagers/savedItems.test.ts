import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  allArtifactSetKeys,
  allArtifactSlotKeys,
  allLocationCharacterKeys,
  allMainStatKeys,
  allSubstatKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import type { IArtifact, IWeapon } from '@genshin-optimizer/gi/good'
import { parseWeapon } from '@genshin-optimizer/gi/good'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import { ArtCharDatabase } from '../ArtCharDatabase'
import { validateArtifact } from './ArtifactDataManager'
import { isSavedArtifact, isSavedWeapon } from './savedItems'

/** Repeatable random numbers (mulberry32) */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
let next = random(1)
beforeEach(() => {
  next = random(1)
  vi.spyOn(Math, 'random').mockImplementation(() => next())
})
afterEach(() => vi.restoreAllMocks())
const pick = <T>(items: readonly T[]): T =>
  items[Math.floor(next() * items.length)]

const junk = [undefined, null, '', 'nope', -1, 0, 0.5, 3, 21, 1e9, true, [], {}]
/** The same JSON with one value (at any depth) changed, taken out, or added */
function changed<T extends object>(saved: T, values: readonly unknown[]): T {
  const copy = structuredClone(saved)
  const spots: [object: Record<string, unknown>, key: string][] = []
  const visit = (object: object) => {
    for (const [key, value] of Object.entries(object)) {
      spots.push([object as Record<string, unknown>, key])
      if (value && typeof value === 'object') visit(value)
    }
    spots.push([object as Record<string, unknown>, 'extra'])
  }
  visit(copy)
  const [object, key] = pick(spots)
  object[key] = pick(values)
  return JSON.parse(JSON.stringify(copy))
}

const database = new ArtCharDatabase(1, new SandboxStorage())
/** What a database keeps of an item: its saved text */
function savedText(kind: 'arts' | 'weapons', item: IArtifact | IWeapon) {
  const id = database[kind].new(item as never)
  const text = database.storage.getString(id)!
  database[kind].set(id, { location: '' })
  database[kind].remove(id)
  return text
}

describe('artifacts and weapons told at a glance as saved by this version', () => {
  it('are taken only when checking them in full changes nothing (artifacts)', () => {
    const values = [
      ...junk,
      ...allMainStatKeys,
      ...allSubstatKeys,
      ...allArtifactSlotKeys,
      ...allArtifactSetKeys.slice(0, 6),
      ...allLocationCharacterKeys.slice(0, 3),
      ...[1, 2, 4, 5, 9, 12, 16, 20, 3.9, 4.1, 5.8, 23, 299],
    ]
    let taken = 0
    let left = 0
    for (let i = 0; i < 6000; i++) {
      const artifact = randomizeArtifact({ level: pick([0, 0, 3, 4, 8, 12]) })
      if (artifact.mainStatKey === 'hp') continue
      artifact.substats[0].initialValue = pick([undefined, 3.9, 16, 5.8])
      const text = savedText('arts', {
        ...artifact,
        location: pick(['', '', 'Bennett', 'Traveler']),
        lock: pick([true, false]),
        ...pick([
          {},
          { totalRolls: 4 },
          { astralMark: true },
          { elixirCrafted: false },
          { unactivatedSubstats: [{ key: 'hp', value: 299 }] },
        ]),
      })
      // (a line moved to its place just now leaves an empty list: gone once it is opened)
      expect(isSavedArtifact(JSON.parse(text))).toBe(
        !text.includes('"unactivatedSubstats":[]')
      )
      let item = JSON.parse(text)
      for (let n = pick([1, 1, 2]); n; n--) item = changed(item, values)
      if (isSavedArtifact(item)) {
        taken++
        expect(JSON.stringify(validateArtifact(item))).toBe(
          JSON.stringify(item)
        )
      } else left++
    }
    // (both happen often enough to mean something)
    expect(taken).toBeGreaterThan(200)
    expect(left).toBeGreaterThan(3000)
  })

  it('are taken only when checking them in full changes nothing (weapons)', () => {
    const values = [
      ...junk,
      ...allWeaponKeys.slice(0, 40),
      ...allLocationCharacterKeys.slice(0, 20),
      ...[1, 2, 5, 6, 20, 40, 70, 80, 90],
    ]
    let taken = 0
    let left = 0
    for (let i = 0; i < 6000; i++) {
      const item = JSON.parse(
        savedText('weapons', {
          key: pick(allWeaponKeys),
          level: Math.ceil(next() * 90),
          ascension: pick([0, 1, 2, 3, 4, 5, 6]),
          refinement: pick([1, 2, 3, 4, 5]),
          location: '',
          lock: pick([true, false]),
        })
      )
      expect(isSavedWeapon(item)).toBe(true)
      const other = changed(item, values)
      if (isSavedWeapon(other)) {
        taken++
        expect(JSON.stringify(parseWeapon(other))).toBe(JSON.stringify(other))
      } else left++
    }
    expect(taken).toBeGreaterThan(200)
    expect(left).toBeGreaterThan(2000)
  })

  it('are no objects of another kind', () => {
    for (const value of [undefined, null, 3, 'x', [], {}, [1, 2]]) {
      expect(isSavedArtifact(value)).toBe(false)
      expect(isSavedWeapon(value)).toBe(false)
    }
    for (const key of ['constructor', '__proto__', 'toString']) {
      expect(isSavedArtifact({ setKey: key })).toBe(false)
      expect(isSavedWeapon({ key })).toBe(false)
    }
  })

  it('open as the same objects, worn by the same characters, as when checked in full', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage())
    for (let i = 0; i < 300; i++)
      database.arts.new({
        ...randomizeArtifact(),
        location: pick(['', 'Bennett', 'Xiangling', 'Traveler', 'Xingqiu']),
      })
    const { entries } = database.storage
    const opened = new ArtCharDatabase(
      1,
      new SandboxStorage(Object.fromEntries(entries))
    )
    expect(opened.arts.data).toEqual(database.arts.data)
    expect(opened.weapons.data).toEqual(database.weapons.data)
    expect(opened.chars.data).toEqual(database.chars.data)
    expect(opened.storage.entries).toEqual(entries)
    for (const artifact of opened.arts.values) {
      expect(Object.isFrozen(artifact)).toBe(true)
      expect(Object.isFrozen(artifact.substats[0])).toBe(true)
      expect(Object.isFrozen(artifact.substats[0].rolls)).toBe(true)
    }
  })
})
