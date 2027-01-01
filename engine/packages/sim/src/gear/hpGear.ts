import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { sameRef } from '../buffWindows'
import type { HpChange, SimContext, SimHit } from '../types'
import type { GearState } from './gearState'

/** Ferrous Shadow's HP threshold per refinement (index 1 to 5) */
export const FERROUS_SHADOW_HP = [-1, 0.7, 0.75, 0.8, 0.85, 0.9]
const EPSILON = 1e-9

/**
 * Gear on while its wielder's HP is at or under a share of its Max HP (Harbinger of Dawn: at or
 * over), stamped on each of the wielder's hits from its HP then (at the snapshot, for a hit that
 * takes its stats earlier); HP not tracked is full
 */
const HP_THRESHOLDS: readonly {
  item: string
  set?: boolean
  path: string[]
  value: string
  on: (hp: number, refinement: () => number) => boolean
}[] = [
  {
    item: 'StaffOfHoma',
    path: ['StaffOfHoma', 'RecklessCinnabar'],
    value: 'on',
    on: (hp) => hp <= 0.5 + EPSILON,
  },
  {
    item: 'FerrousShadow',
    path: ['FerrousShadow', 'Unbending'],
    value: 'on',
    on: (hp, refinement) => hp <= FERROUS_SHADOW_HP[refinement()] + EPSILON,
  },
  {
    item: 'HarbingerOfDawn',
    path: ['HarbingerOfDawn', 'SkyPiercingMight'],
    value: 'on',
    on: (hp) => hp >= 0.9 - EPSILON,
  },
  {
    item: 'Berserker',
    set: true,
    path: ['Berserker', 'hp'],
    value: '70',
    on: (hp) => hp <= 0.7 + EPSILON,
  },
]

const NONE: { owner: CharacterKey; path: string[]; value: string }[] = []
const SONG_OF_DAYS_PAST = ['SongOfDaysPast', 'healing']
const SONG_TAGS = new Set(['normal', 'charged', 'plunge', 'skill', 'burst'])
const SONG_WORN = 'SongOfDaysPast#4'

/** Song of Days Past's Yearning and the Waves of Days Past the one before it became */
interface Song {
  yearning?: { owner: CharacterKey; amount: number }
  waves?: { owner: CharacterKey; value: string; left: number; end: number }
}

/** A heal as its healer gave it: overflow, the Bond it paid and what the target's kit withheld */
export const fullHeal = (change: HpChange) =>
  change.amount + change.overheal + change.bondAbsorbed + (change.blocked ?? 0)

/**
 * The gear that reads the wielder's HP at its hits (threshold weapons and Berserker) and Song of
 * Days Past's 4-piece. Their conditionals are declared off: on only where the simulation stamps
 * them.
 */
export function hpGear(g: GearState) {
  const holds = (k: CharacterKey, item: string, set?: boolean) =>
    set ? g.opens(k, item) : g.holds(k, item)
  const heldBy = new Map<CharacterKey, typeof HP_THRESHOLDS>()
  for (const k of g.members) {
    const held = HP_THRESHOLDS.filter(({ item, set }) => holds(k, item, set))
    heldBy.set(k, held)
    for (const { path, value } of held) g.window(k, path, value, 0, 0)
    if (g.opens(k, 'SongOfDaysPast'))
      g.window(k, SONG_OF_DAYS_PAST, '1000', 0, 0)
  }
  // Song of Days Past (kqmsim songofdayspast.go): one Yearning for all wearers records their heals
  // (overflow included, up to 15,000) for 6 s, then Waves of Days Past adds 8% of it to the active
  // member's next 5 Normal, Charged, Plunging, Skill and Burst hits within 10 s. Who only tries the
  // set has one of its own, as if nobody else wore it.
  const wearers = g.members.filter((k) => g.gear.peek(k, SONG_WORN))
  const songs = new Map<CharacterKey | undefined, Song>()
  const songOf = (healer: CharacterKey) => {
    if (wearers.some((k) => k !== healer)) g.gear.note(healer, SONG_WORN)
    const own = wearers.includes(healer) ? undefined : healer
    let song = songs.get(own)
    if (!song) songs.set(own, (song = {}))
    return song
  }
  const record = (ctx: SimContext, change: HpChange) => {
    const song = songOf(change.source)
    if (!song.yearning) {
      const next = { owner: change.source, amount: 0 }
      song.yearning = next
      ctx.at(360, (c) => {
        song.yearning = undefined
        const thousands = Math.min(15, Math.round(next.amount / 1000))
        song.waves = thousands
          ? {
              owner: next.owner,
              value: `${thousands * 1000}`,
              left: 5,
              end: c.now + 600,
            }
          : undefined
      })
    }
    song.yearning.amount = Math.min(
      15000,
      song.yearning.amount + fullHeal(change)
    )
  }
  const stamp = (
    hit: SimHit,
    owner: CharacterKey,
    path: string[],
    value: string
  ) => {
    hit.states = [...(hit.states ?? []), { owner, path, value }]
  }
  /** The threshold gear of `k` at an HP ratio, on or off */
  const states = (k: CharacterKey, hpRatio: () => number | undefined) => {
    const held = heldBy.get(k)
    if (!held?.length) return NONE
    const hp = hpRatio() ?? 1
    return held.map((x) => ({
      owner: k,
      path: x.path,
      value: x.on(hp, () => g.gear.refinement(k, x.item)) ? x.value : '',
    }))
  }
  return {
    states,
    onHit(ctx: SimContext, hit: SimHit) {
      const k = hit.characterKey
      if (
        hit.path[0] === '_marker' &&
        hit.path[1] === 'healed' &&
        hit.hpChange &&
        g.opens(hit.hpChange.source, 'SongOfDaysPast')
      )
        record(ctx, hit.hpChange)
      if (hit.path[0].startsWith('_')) return
      for (const state of states(k, () => ctx.hpRatio(k))) {
        const { path, value } =
          hit.snapshotStates?.find((s) => sameRef(s, state)) ?? state
        stamp(hit, k, path, value)
      }
      if (
        hit.path[0] === 'reaction' ||
        hit.damage === false ||
        hit.onField !== k ||
        !SONG_TAGS.has(hit.tag)
      )
        return
      for (const { waves } of songs.values())
        if (waves && waves.left > 0 && hit.t < waves.end) {
          waves.left--
          stamp(hit, waves.owner, SONG_OF_DAYS_PAST, waves.value)
        }
    },
  }
}
