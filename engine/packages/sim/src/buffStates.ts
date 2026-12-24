import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  extendHitlagEnd,
  refKey,
  type WindowEnd,
  windowKey,
  windowReader,
  windowsValueAt,
} from './buffWindows'
import { ownerSnapshots } from './ownerSnapshots'
import { refsOfSnapshot } from './simSnapshots'
import type { SimulationResult } from './simulationTypes'
import type { SimBuffOwner, SimBuffWindow, SimHit } from './types'

export type BuffRef = { owner: SimBuffOwner; path: string[] }
type BuffState = BuffRef & { value: string }

/** Every buff's state, in the buffs' order ('' when off): one object for each distinct list */
export type BuffValues = readonly string[]

/** Append every modelled buff ref in `sim` not already in `known` (in simulation order). */
export function collectBuffRefs(
  sim: SimulationResult,
  refs: BuffRef[],
  known: Set<string>
) {
  const add = (b: BuffRef, key: string) => {
    if (known.has(key)) return
    known.add(key)
    refs.push({ owner: b.owner, path: b.path })
  }
  const isModelled = (b: BuffRef) => !b.path[1]?.startsWith('_')
  for (const b of sim.simOnlyBuffs ?? []) if (isModelled(b)) add(b, refKey(b))
  for (const b of sim.buffWindows) if (isModelled(b)) add(b, windowKey(b))
  for (const b of sim.countedBuffs) if (isModelled(b)) add(b, refKey(b))
  for (const h of sim.hits)
    for (const b of h.states ?? []) if (isModelled(b)) add(b, refKey(b))
}

/** Buffs' states by their places */
export type BuffChanges = ReadonlyMap<number, string>

/** Lists of buffs' states as one object for each distinct one, with its number */
class ValueLists {
  private readonly known = new Map<
    BuffValues,
    { number: number; hash: number }
  >()
  private readonly byHash = new Map<number, BuffValues[]>()
  private readonly valueNumbers = new Map<string, number>([['', 0]])
  private readonly weights: number[]

  constructor(private readonly length: number) {
    this.weights = Array.from(
      { length },
      (_, place) => Math.imul(place + 1, 0x9e3779b1) | 1
    )
  }

  numberOf(list: BuffValues) {
    return this.known.get(list)!.number
  }

  /** The list with these values */
  of(values: BuffValues): BuffValues {
    let hash = 0
    for (let i = 0; i < this.length; i++)
      if (values[i]) hash = (hash + this.part(i, values[i])) | 0
    return this.withHash(hash, values)
  }

  /** A list from here with these changes */
  with(list: BuffValues, changes: BuffChanges): BuffValues {
    let { hash } = this.known.get(list)!
    let values: string[] | undefined
    for (const [place, value] of changes) {
      if (value === list[place]) continue
      hash =
        (hash + this.part(place, value) - this.part(place, list[place])) | 0
      values ??= [...list]
      values[place] = value
    }
    return values ? this.withHash(hash, values) : list
  }

  /** The lists as changes come in, from all buffs off: the one after each frame's */
  following(changes: readonly BuffChange[]) {
    const values: string[] = Array(this.length).fill('')
    const frames: number[] = []
    const lists = [this.of(values)]
    let hash = 0
    for (let i = 0; i < changes.length; ) {
      const { t } = changes[i]
      for (; i < changes.length && changes[i].t === t; i++) {
        const { place, value } = changes[i]
        hash =
          (hash + this.part(place, value) - this.part(place, values[place])) | 0
        values[place] = value
      }
      frames.push(t)
      lists.push(this.withHash(hash, values))
    }
    return { frames, lists }
  }

  /** A value's part of its list's hash: the sum of all */
  private part(place: number, value: string) {
    let number = this.valueNumbers.get(value)
    if (number === undefined)
      this.valueNumbers.set(value, (number = this.valueNumbers.size))
    return Math.imul(this.weights[place], number)
  }

  private withHash(hash: number, values: BuffValues) {
    const same = this.byHash.get(hash)
    const known = same?.find((list) => list.every((v, i) => v === values[i]))
    if (known) return known
    const list = [...values]
    if (same) same.push(list)
    else this.byHash.set(hash, [list])
    this.known.set(list, { number: this.known.size, hash })
    return list
  }
}

/** A buff (its place among them) changes to `value` at frame `t` */
type BuffChange = { t: number; place: number; value: string }

/** A member's frames read one by one, before all of its buffs' changes are worked out */
const FEW_FRAMES = 2

/** How many of `frames` (in order) are at or before `t` */
function countUntil(frames: readonly number[], t: number) {
  let low = 0
  let high = frames.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (frames[middle] <= t) low = middle + 1
    else high = middle
  }
  return low
}

/** Every buff the simulation decides, and its state at each hit ('' when off) */
export function buffStates(
  sim: SimulationResult,
  declared: readonly BuffRef[] = [],
  {
    current,
    allDeclared,
    endAt: knownEnd,
  }: {
    /** The members' own states (`SimBuffWindow.offOnly` buffs count only where one is saved) */
    current?: (owner: SimBuffOwner, path: string[]) => string | undefined
    /** The simulation has no other buffs than those declared */
    allDeclared?: boolean
    /** A window's end for a member with its hitlag, where the running simulation knows it */
    endAt?: WindowEnd
  } = {}
) {
  const pauses =
    sim.hitlagEvents ??
    sim.hits.filter((h) => h.path.join('.') === '_marker.hitlag')
  const ends = new Map<SimBuffWindow, Map<CharacterKey, number>>()
  const lengthenedEnd: WindowEnd = (window, character) => {
    if (!window.hitlag) return window.end
    let byCharacter = ends.get(window)
    if (!byCharacter) ends.set(window, (byCharacter = new Map()))
    const cached = byCharacter.get(character)
    if (cached !== undefined) return cached
    const { end } = extendHitlagEnd(window, character, pauses, 0, {
      end: window.end,
      enemyPauseEnd: -1,
    })
    byCharacter.set(character, end)
    return end
  }
  const endAt = knownEnd ?? lengthenedEnd
  const refs = [...declared]
  if (!allDeclared) collectBuffRefs(sim, refs, new Set(declared.map(refKey)))
  const keys = refs.map(refKey)
  const placeOf = new Map(keys.map((key, place) => [key, place]))
  const windowsOf = new Map<string, SimBuffWindow[]>()
  for (const w of sim.buffWindows) {
    const key = windowKey(w)
    const own = windowsOf.get(key)
    if (own) own.push(w)
    else windowsOf.set(key, [w])
  }
  const offOnly = keys.map((key) => windowsOf.get(key)?.every((w) => w.offOnly))
  const blank = refs.map(
    (ref, place) => offOnly[place] && !current?.(ref.owner, ref.path)
  )
  const lists = new ValueLists(refs.length)

  /** Buffs that cover a number of hits: their states by the hit's index, the first one's */
  const countedAt = new Map<number, Map<number, string>>()
  const counted = new Set<number>()
  for (const buff of sim.countedBuffs) {
    const place = placeOf.get(refKey(buff))
    if (place === undefined) continue
    counted.add(place)
    if (blank[place]) continue
    for (const index of buff.hits) {
      let own = countedAt.get(index)
      if (!own) countedAt.set(index, (own = new Map()))
      if (!own.has(place)) own.set(place, buff.value)
    }
  }

  const timed = keys.flatMap((key, place) => {
    const windows = windowsOf.get(key)
    if (!windows || blank[place] || counted.has(place)) return []
    return {
      place,
      windows,
      read: windowReader(refs[place].path, windows, endAt),
      /** Its state is not the same for every member */
      byMember: windows.some((w) => w.recipient || w.hitlag === 'recipient'),
    }
  })
  const changesOf = (
    { place, windows, read }: (typeof timed)[number],
    member: CharacterKey
  ) => {
    const frames: number[] = []
    for (const w of windows) {
      if (w.recipient && w.recipient !== member) continue
      const end = endAt(w, member)
      if (end > w.start) frames.push(w.start, end)
    }
    frames.sort((a, b) => a - b)
    const changes: BuffChange[] = []
    let value = ''
    for (const [i, t] of frames.entries()) {
      if (t === frames[i - 1]) continue
      const next = read({ t, characterKey: member })
      if (next !== value) changes.push({ t, place, value: (value = next) })
    }
    return changes
  }
  const inOrder = (changes: BuffChange[]) => changes.sort((a, b) => a.t - b.t)
  let everyones: BuffChange[] | undefined
  const timelines = new Map<CharacterKey, ReturnType<ValueLists['following']>>()
  const timelineOf = (member: CharacterKey) => {
    let timeline = timelines.get(member)
    if (!timeline) {
      everyones ??= inOrder(
        timed.flatMap((buff) => (buff.byMember ? [] : changesOf(buff, member)))
      )
      const own = timed.flatMap((buff) =>
        buff.byMember ? changesOf(buff, member) : []
      )
      timeline = lists.following(inOrder([...everyones, ...own]))
      timelines.set(member, timeline)
    }
    return timeline
  }

  const lateWindows = sim.buffWindows.filter((w) => w.late && w.end > w.start)
  /** The places of buffs with a window written after the fact (`SimBuffWindow.late`) on at `t` */
  const lateAt = (t: number, character: CharacterKey) => {
    const late = new Set<number>()
    for (const w of lateWindows)
      if (
        w.start <= t &&
        t < endAt(w, character) &&
        (!w.recipient || w.recipient === character)
      )
        late.add(placeOf.get(windowKey(w)) ?? -1)
    late.delete(-1)
    return late
  }
  /** A hit's own states (`SimHit.states`; the first one for a buff) */
  const ownStates = (hit: SimHit): BuffChanges => {
    const own = new Map<number, string>()
    for (const s of hit.states ?? []) {
      const place = placeOf.get(refKey(s))
      if (place !== undefined && !own.has(place))
        own.set(place, blank[place] ? '' : s.value)
    }
    return own
  }
  const framesRead = new Map<CharacterKey, number>()
  /** Every buff's state at a member's frame */
  const stateAt = (member: CharacterKey, t: number): BuffValues => {
    const read = framesRead.get(member) ?? 0
    if (read < FEW_FRAMES) {
      framesRead.set(member, read + 1)
      const values: string[] = Array(refs.length).fill('')
      for (const { place, windows } of timed)
        values[place] = windowsValueAt(refs[place].path, windows, endAt, {
          t,
          characterKey: member,
        })
      return lists.of(values)
    }
    const { frames, lists: following } = timelineOf(member)
    return following[countUntil(frames, t)]
  }
  /** The same for a hit: with the buffs that cover its number (`index`) and its own states */
  const stateOfHit = (
    member: CharacterKey,
    t: number,
    index: number,
    own?: BuffChanges
  ): BuffValues => {
    const values = stateAt(member, t)
    const covering = countedAt.get(index)
    const covered = covering ? lists.with(values, covering) : values
    return own?.size ? lists.with(covered, own) : covered
  }

  /** By a simulation's buffs (`refsOfSnapshot`), their places here */
  const placesOf = new Map<readonly BuffRef[], number[]>()
  const placesFor = (states: readonly BuffState[]) => {
    const own = refsOfSnapshot(states)
    if (!own) return states.map((s) => placeOf.get(refKey(s)) ?? -1)
    let places = placesOf.get(own)
    if (!places) placesOf.set(own, (places = []))
    while (places.length < own.length)
      places.push(placeOf.get(refKey(own[places.length])) ?? -1)
    return places
  }
  const readStates = new WeakMap<
    readonly BuffState[],
    { values: BuffValues; has: (place: number) => boolean }
  >()
  /**
   * A list of states as each buff's value (the first one for a buff; '' if none), and which buffs
   * it `has`. A snapshot is one list for every stat and hit that takes it: read once.
   */
  const valuesFrom = (states: readonly BuffState[]) => {
    const known = readStates.get(states)
    if (known) return known
    const places = placesFor(states)
    const values: string[] = Array(refs.length).fill('')
    const listed = new Uint8Array(refs.length)
    for (let i = states.length - 1; i >= 0; i--)
      if (places[i] >= 0) {
        values[places[i]] = states[i].value
        listed[places[i]] = 1
      }
    const read = { values: lists.of(values), has: (p: number) => !!listed[p] }
    readStates.set(states, read)
    return read
  }
  const statesByList = new Map<BuffValues, BuffState[]>()
  /** A list as states: every buff's, on or off */
  const statesOf = (values: BuffValues) => {
    let states = statesByList.get(values)
    if (!states) {
      states = refs.map((ref, place) => ({ ...ref, value: values[place] }))
      statesByList.set(values, states)
      readStates.set(states, { values, has: () => true })
    }
    return states
  }
  return {
    refs,
    offOnly,
    ownStates,
    stateAt,
    stateOfHit,
    lateAt,
    valuesFrom,
    statesOf,
    withChanges: (list: BuffValues, changes: BuffChanges) =>
      lists.with(list, changes),
    numberOf: (list: BuffValues) => lists.numberOf(list),
    givenSnapshots: ownerSnapshots({
      windows: sim.buffWindows,
      stateAt,
      statesOf,
      numberOf: (list) => lists.numberOf(list),
      endAt,
    }),
  }
}
