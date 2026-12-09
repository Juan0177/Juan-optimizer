import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'

/**
 * Normal and Charged Attack energy (gcsim/kqmsim `SetupOnNormalHitEnergy`, the game's): a hit has
 * a chance to restore 1 flat Energy to its attacker. The chance starts at 0 (10% with a sword),
 * grows by the weapon's step with each miss and is reset by a success or by a swap; a success
 * starts a 12-frame pause for the whole party. A radiance's hit (Sandrone's Stellar beams, Mitya's
 * Stellar ticks) does not roll: the game tags it StarSuperconductor/StarSwirl, not ExtraAttack.
 */
const ATTACK_ENERGY: Record<string, { base: number; step: number }> = {
  sword: { base: 0.1, step: 0.05 },
  claymore: { base: 0, step: 0.1 },
  polearm: { base: 0, step: 0.04 },
  bow: { base: 0, step: 0.05 },
  catalyst: { base: 0, step: 0.1 },
}

/** Frames the party gets no attack energy after a hit restores some */
const ATTACK_ENERGY_PAUSE = 12

/** One way the random draws can have gone so far, and how likely it is */
interface AttackEnergyState {
  probability: number
  /** Each attacker's chance, where it is not its weapon's base */
  chances: Map<CharacterKey, number>
  /** The first frame a hit can restore energy again */
  pauseUntil: number
}

const stateKey = (chances: Map<CharacterKey, number>, pauseUntil: number) =>
  `${pauseUntil}|${[...chances]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, p]) => `${k}:${p}`)
    .join(',')}`

/**
 * Each member's expected Energy a rotation from its Normal and Charged Attack hits in the played
 * rotation: the exact expectation of the random energy above, worked out over every way the
 * draws can go (the chances and the pause are all a hit's odds depend on)
 */
export function attackEnergyFromRotation(
  sim: Pick<SimulationResult, 'start' | 'frames' | 'hits' | 'swaps'>,
  keys: readonly CharacterKey[],
  rotations = 1,
  onGain?: (frame: number, character: CharacterKey, amount: number) => void
): Partial<Record<CharacterKey, number>> {
  const start = sim.start
  const end = sim.start + sim.frames
  const hits = sim.hits
    .filter(
      (h) =>
        (h.tag === 'normal' || h.tag === 'charged') &&
        !h.path[0].startsWith('_') &&
        keys.includes(h.characterKey) &&
        h.t < end
    )
    .sort((a, b) => a.t - b.t)
  if (!hits.length) return {}
  const swaps = (sim.swaps ?? []).map((s) => s.start).sort((a, b) => a - b)
  const rule = (k: CharacterKey) =>
    ATTACK_ENERGY[getCharStat(k).weaponType] ?? ATTACK_ENERGY['sword']
  const totals = new Map<CharacterKey, number>()
  const gains = onGain && new Map<SimHit, number>()
  let states: AttackEnergyState[] = [
    {
      probability: 1,
      chances: new Map(),
      pauseUntil: Number.NEGATIVE_INFINITY,
    },
  ]
  let swap = 0
  for (const h of hits) {
    let swapped = false
    for (; swap < swaps.length && swaps[swap] <= h.t; swap++) swapped = true
    const k = h.characterKey
    const { base, step } = rule(k)
    const next = new Map<string, AttackEnergyState>()
    const add = (
      probability: number,
      chances: Map<CharacterKey, number>,
      pauseUntil: number
    ) => {
      if (!(probability > 0)) return
      const until = pauseUntil > h.t ? pauseUntil : Number.NEGATIVE_INFINITY
      const key = stateKey(chances, until)
      const had = next.get(key)
      if (had) had.probability += probability
      else next.set(key, { probability, chances, pauseUntil: until })
    }
    let gained = 0
    for (const state of states) {
      const chances = swapped ? new Map<CharacterKey, number>() : state.chances
      if (h.t < state.pauseUntil) {
        add(state.probability, chances, state.pauseUntil)
        continue
      }
      const chance = chances.get(k) ?? base
      // (a draw in [0, 1) succeeds at or below the chance)
      const success = Math.min(1, Math.max(0, chance))
      const missed = new Map(chances).set(k, chance + step)
      add(state.probability * (1 - success), missed, state.pauseUntil)
      const reset = new Map(chances)
      reset.delete(k)
      add(state.probability * success, reset, h.t + ATTACK_ENERGY_PAUSE)
      gained += state.probability * success
    }
    states = [...next.values()]
    if (h.t >= start && gained > 0) {
      totals.set(k, (totals.get(k) ?? 0) + gained)
      gains?.set(h, gained)
    }
  }
  const per = Math.max(1, rotations)
  if (onGain && gains)
    for (const [hit, amount] of gains) onGain(hit.t, hit.characterKey, amount)
  return Object.fromEntries(
    [...totals].map(([k, n]) => [k, Math.round((n / per) * 100) / 100])
  )
}
