import type {
  SimBuffOwner,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { rotationAttacks } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamEnergyCritHit,
  TeamEnergyTrace,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { favoniusChance, favoniusCooldown } from './energyWeapons'
import { favoniusCrit } from './weaponTriggers'

/** How a play's attacks carry their buff states: the conditionals they differ from */
export interface CritContextReader {
  current: (owner: SimBuffOwner, path: string[]) => string | undefined
  /** The play's gear effects stay explicit (as its attacks keep them) */
  explicitGear: boolean
}

/** A short, stable key of a CRIT context (cyrb53 of its JSON) */
function critKey(text: string) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * The CRIT contexts of a play's hits: each hit's attack as the play's attacks group them (its
 * buff states, member on the field, reaction contributors), once per distinct one
 */
export function critContexts(sim: SimulationResult, reader: CritContextReader) {
  const hitAttacks = new Map<
    SimHit,
    { characterKey: CharacterKey; index: number }
  >()
  // (a zero-damage hit too: it can still trigger Favonius with its CRIT)
  const attacks = rotationAttacks(
    sim,
    reader.current,
    [],
    hitAttacks,
    reader.explicitGear,
    true
  )
  const critHits: TeamEnergyCritHit[] = []
  const placed = new Map<string, string>()
  const known = new Set<string>()
  // (a play's attacks share their lists of states: each one's key made once)
  const listKeys = new Map<object, string>()
  const listKey = (_: string, value: unknown) => {
    if (!Array.isArray(value) || !value[0]?.owner || value[0].stat) return value
    let key = listKeys.get(value)
    if (!key) listKeys.set(value, (key = critKey(JSON.stringify(value))))
    return key
  }
  const critOf = (hit: SimHit) => {
    const ref = hitAttacks.get(hit)
    const attack = ref && attacks[ref.characterKey]?.[ref.index]
    if (!ref || !attack) return undefined
    const group = `${ref.characterKey}:${ref.index}`
    const placedKey = placed.get(group)
    if (placedKey !== undefined) return placedKey
    const context = { ...attack, hits: 1 }
    const key = critKey(JSON.stringify([ref.characterKey, context], listKey))
    placed.set(group, key)
    if (!known.has(key)) {
      known.add(key)
      critHits.push({ key, characterKey: ref.characterKey, attack: context })
    }
    return key
  }
  return { critHits, critOf }
}

/** A Favonius hit's CRIT chance: its context's (`crit`), for the builds checked; else the assumed one */
export function favoniusHitCrit(
  settings: Pick<TeamOptEnergyCalculator, 'favoniusCrit'>,
  character: CharacterKey,
  crit: string | undefined
) {
  const chance = crit === undefined ? undefined : settings.favoniusCrit?.[crit]
  return chance ?? favoniusCrit(character)
}

/**
 * A Favonius holder's triggers over a trace: each hit's chance to trigger (ready, a CRIT, the
 * refinement's chance). Within a cooldown the triggers exclude one another; a repeating trace
 * seeds the loops before it, so a trigger late in a loop holds the next loop's early hits.
 */
export function favoniusTriggers(
  trace: Pick<TeamEnergyTrace, 'frames' | 'repeat'>,
  settings: Pick<TeamOptEnergyCalculator, 'favoniusCrit'>,
  character: CharacterKey,
  hits: readonly { frame: number; crit?: string }[],
  refinement: number | undefined
): { frame: number; chance: number }[] {
  const sorted = [...hits].sort((a, b) => a.frame - b.frame)
  const cooldown = favoniusCooldown(refinement) * 60
  const odds = favoniusChance(refinement)
  const chances = sorted.map(
    (hit) => favoniusHitCrit(settings, character, hit.crit) * odds
  )
  const procs: { frame: number; chance: number }[] = []
  const counted: { frame: number; chance: number }[] = []
  let expired = 0
  let unavailable = 0
  const warm = trace.repeat ? Math.ceil(cooldown / trace.frames) + 1 : 0
  for (let cycle = -warm; cycle <= 0; cycle++)
    sorted.forEach((hit, i) => {
      const frame = hit.frame + cycle * trace.frames
      while (expired < procs.length && procs[expired].frame + cooldown <= frame)
        unavailable -= procs[expired++].chance
      const chance = Math.max(0, 1 - unavailable) * chances[i]
      procs.push({ frame, chance })
      unavailable += chance
      if (cycle === 0) counted.push({ frame: hit.frame, chance })
    })
  return counted
}
