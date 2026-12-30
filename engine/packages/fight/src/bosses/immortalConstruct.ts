import {
  FIGHT_LIMIT,
  hpRun,
  phaseParts,
  phaseRes,
  playedCycles,
  radianceOf,
} from '../fightModel'
import type {
  FightEstimate,
  FightNote,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss } from '../stygianBosses'

/** Immortal Construct: Petrified Delusion's stage (its boss id) */
export const IMMORTAL_CONSTRUCT_BOSS = 1015062

/**
 * The Immortal Construct's Fearless/Dire values (the game files' Zharptitsa_02 abilities, their
 * LeyLineChallenge branch, and its AI config)
 */
export const IMMORTAL_CONSTRUCT = {
  /** Its first Lifeflare: Tenacity 5 s in, its second 20 s after leaving the first; then none */
  first: 5,
  again: 20,
  states: 2,
  /** Into its 6 s entry: its HP spent and its layers up, Radiance on it read until then */
  spent: 2.5,
  radianceUntil: 4.6,
  entry: 6,
  /** It spends 9% of its Max HP for 9 layers of 4.5% each; Radiance: 2 layers fewer */
  cost: 0.09,
  layers: 9,
  layerHp: 0.045,
  /** With 9% or less left it spends nothing: a layer for each 1% it has left */
  layerPerHp: 0.01,
  radianceLayers: 2,
  /** A layer gone (Radiance's too): 1% of its Max HP */
  layerCost: 0.01,
  /** The state lasts 50 s, or until 1 layer is left; then its finisher (its length an estimate) */
  window: 50,
  finisher: 4,
  finisherHeal: 0.15,
  /** Each of its attacks that deals DMG heals 3%, a third of it under Radiance */
  hitHeal: 0.03,
  radianceHeal: 0.33,
  /** How many of them land in each state on an unshielded team (assumed) */
  hits: 3,
} as const

/**
 * Immortal Construct: Petrified Delusion (`IMMORTAL_CONSTRUCT`): twice in the fight it spends 9% of
 * its Max HP for 9 restoring shields (2 fewer under Radiance: Stellar Glimmer) that take the damage
 * at +40% RES, each one broken costing it 1%. In that state its attacks that deal DMG heal it, never
 * past its HP before; with 1 layer left, or after 50 s, its finisher heals 15% and ends the state,
 * unless the last layer breaks first.
 */
export function immortalConstruct(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const C = IMMORTAL_CONSTRUCT
  const regular = phaseRes(boss, 'regular')!
  const shielded = phaseRes(boss, 'shielded')!
  const notes: FightNote[] = ['finisherEstimated']
  const cycles = playedCycles(team, settings)
  const radianceIn = cycles
    ? (from: number, to: number) =>
        cycles.firstIn((c) => c.radiance, from, to) !== undefined
    : (() => {
        const radiance = radianceOf(team, notes)
        return (from: number, to: number) =>
          radiance.firstIn(from, to) !== undefined
      })()
  const run = hpRun(hp, team, settings)
  if (run.opening) notes.push('opening')
  const byHand = settings.hitsTaken !== undefined
  notes.push(byHand ? 'playSet' : 'hitsAssumed')
  const hitCount = settings.hitsTaken ?? C.hits
  const blocked = (t: number) =>
    !byHand &&
    (cycles
      ? cycles.firstIn((c) => c.shields?.any, t, t) !== undefined
      : !!team.shielder)
  if (!byHand && !cycles && team.shielder) notes.push('shieldAssumed')

  const layerHp = C.layerHp * hp
  let states = 0
  let gained = 0
  let broken = 0
  let underRadiance = 0
  let inStates = 0
  let lost = 0
  let hits = 0
  let hitHp = 0
  let finishers = 0
  let finisherHp = 0
  run.to('regular', regular, C.first)
  while (run.left > 0 && run.t < FIGHT_LIMIT && states < C.states) {
    const start = run.t
    if (run.to('regular', regular, start + C.spent)) break
    if (run.t >= FIGHT_LIMIT) break
    states++
    const before = run.left
    const canPay = before > C.cost * hp
    const radiance = radianceIn(start + C.spent, start + C.radianceUntil)
    let layers: number = canPay
      ? C.layers
      : Math.max(1, Math.floor(before / (C.layerPerHp * hp) + 1e-9))
    const cut = radiance ? Math.min(C.radianceLayers, layers - 1) : 0
    if (cut) underRadiance++
    layers -= cut
    gained += layers
    lost += run.take(
      'layersCost',
      ((canPay ? C.cost : 0) + cut * C.layerCost) * hp
    )
    const entered = run.t
    const active = start + C.entry
    const end = active + C.window
    const hitTimes = Array.from(
      { length: hitCount },
      (_, i) => active + (C.window * (i + 0.5)) / hitCount
    )
    let taken = 0
    let finishAt: number | undefined
    const heal = (kind: 'hitHeal' | 'finisherHeal', amount: number) => {
      const room = Math.min(amount, before - run.left)
      return room > 1e-6 ? run.heal(kind, room) : 0
    }
    while (run.left > 0 && layers > 0 && run.t < FIGHT_LIMIT - 1e-9) {
      if (finishAt === undefined && (layers === 1 || run.t >= end - 1e-9))
        finishAt = Math.max(run.t, active) + C.finisher
      const breakAt = run.dealtAt(shielded, layerHp - taken)
      const hitAt = hitTimes[0] ?? Number.POSITIVE_INFINITY
      const next = Math.min(breakAt, finishAt ?? end, hitAt, FIGHT_LIMIT)
      const left = layers - taken / layerHp
      const dealt = run.deals(shielded, next)
      run.hold('layered', shielded, next, [left, left - dealt / layerHp])
      taken += dealt
      if (breakAt <= next + 1e-9) {
        layers--
        broken++
        taken = 0
        lost += run.take('layerBroken', C.layerCost * hp)
      } else if (finishAt !== undefined && finishAt <= next + 1e-9) {
        finishers++
        finisherHp += heal('finisherHeal', C.finisherHeal * hp)
        break
      } else if (hitAt <= next + 1e-9) {
        hitTimes.shift()
        if (blocked(next)) continue
        hits++
        hitHp += heal(
          'hitHeal',
          C.hitHeal * hp * (radianceIn(next, next) ? C.radianceHeal : 1)
        )
      }
    }
    inStates += run.t - entered
    if (states < C.states && run.left > 0)
      run.to('regular', regular, run.t + C.again)
  }
  if (run.left > 0) run.to('regular', regular, FIGHT_LIMIT)
  return {
    seconds: run.seconds(),
    parts: [
      {
        key: 'layers',
        count: states,
        gained,
        broken,
        radiance: underRadiance,
        seconds: inStates,
        hp: lost / hp,
      },
      ...(hits || finishers
        ? [
            {
              key: 'layerHeals' as const,
              hits,
              hitHp: hitHp / hp,
              finishers,
              finisherHp: finisherHp / hp,
            },
          ]
        : []),
      ...phaseParts(run.segments, ['regular']),
    ],
    timeline: {
      segments: run.segments,
      events: run.events,
      meter: { key: 'layers', max: C.layers },
    },
    notes,
    modelled: true,
  }
}
