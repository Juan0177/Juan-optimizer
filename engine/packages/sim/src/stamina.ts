import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import type { RotationAction } from './parse'
import type { SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { SimContext } from './types'
import type { WornGear } from './wornGear'

/** The party's Stamina with every upgrade (the game's STAMINA_LIMIT and EXTRA_STAMINA_LIMIT) */
export const STAMINA_MAX = 240
/** It recovers 25 a second, from 1.5 s after it was last used */
const RECOVERY_PER_FRAME = 25 / 60
const RECOVERY_DELAY = 90
const DASH_COST = 18
/** A dash takes its cost at its end (gcsim: a frame before), a Charged Attack at its start */
const DASH_FRAMES = 20
/** A claymore's spin takes 40 a second: half a second, as long as a kit that models none plays */
const CHARGED_COST = {
  sword: 20,
  polearm: 25,
  catalyst: 50,
  claymore: 20,
  bow: 0,
}
/**
 * How far short of its cost a Charged Attack can start (Flexible_Stamina in the game files). A
 * claymore's spin starts on any Stamina and only ends early without it, unless its cost is paid
 * at once
 */
const CHARGED_LEEWAY = 2
const OWN_LEEWAY: Partial<Record<CharacterKey, number>> = {
  AratakiItto: 2,
  Charlotte: 0,
  Columbina: 5,
  Kinich: 2,
  Klee: 0,
  Lauma: 5,
  Mavuika: 2,
  Mitya: 5,
  Mualani: 0,
  Nahida: 5,
  Neuvillette: 0,
  SangonomiyaKokomi: 0,
  Skirk: 0,
  Varka: 2,
  Wanderer: 5,
  Xianyun: 5,
  YumemizukiMizuki: 0,
}
/** Nefer's starts on what a second of her Slither takes (18.15, less 2), whatever it costs */
const NEFER_NEEDS = 16.15
/** Passives that take 20% off the party's dashes, once however many are in it */
const DASH_CUT = 0.2
const DASH_CUT_KEYS: readonly CharacterKey[] = [
  'Chevreuse',
  'KaedeharaKazuha',
  'Kaeya',
  'Razor',
  'ShikanoinHeizou',
]
const ANEMO_RESONANCE_CUT = 0.15

/** Something that lowers what actions take, by a share of their cost */
export interface StaminaCut {
  share: number
  frames: number
  dashOnly?: true
  /** Only this member's actions */
  member?: CharacterKey
  /** A weapon's: for `member` when it holds it (asked once Stamina runs short: `WornGear`) */
  weapon?: string
}

/** The party's Stamina at a frame, as kits and gear read and change it */
export interface SimStamina {
  readonly value: number
  /** What a state drains, apart from its actions' costs (reductions are taken off it) */
  spend(amount: number): void
  restore(amount: number): void
  /** It does not recover while held (the 1.5 s since its last use still pass) */
  holdRecovery(held: boolean): void
  /** The same source again replaces its cut */
  cutCost(source: string, cut: StaminaCut): void
}

export interface StaminaContext {
  readonly stamina: SimStamina
}

export interface StaminaKit<S> {
  /**
   * The Stamina a Charged Attack or a dash takes in the member's current state (no side effects).
   * Undefined: its weapon's Charged Attack cost, or an ordinary dash's 18
   */
  staminaCost?(
    ctx: SimContext,
    state: S,
    action: RotationAction
  ): number | undefined
}

/** What there must be of it for an action that costs `cost` to start */
function neededFor(
  characterKey: CharacterKey,
  action: RotationAction,
  cost: number
) {
  if (action.kind === 'dash') return cost
  if (characterKey === 'Nefer') return Math.min(cost, NEFER_NEEDS)
  const spins = getCharStat(characterKey).weaponType === 'claymore'
  return cost - (OWN_LEEWAY[characterKey] ?? (spins ? cost : CHARGED_LEEWAY))
}

/** The party's Stamina over a run, worked out from its last change instead of frame by frame */
export function createStamina(
  { push, states }: Pick<SimTimeline, 'push' | 'states'>,
  {
    ctxAt,
    elements,
    gear,
    kits,
    members,
  }: {
    ctxAt: (t: number, actor: CharacterKey) => SimContext
    elements: SimulationRequest['elements']
    gear: WornGear
    kits: NonNullable<SimulationRequest['kits']>
    members: SimulationRequest['members']
  }
) {
  let value = STAMINA_MAX
  let changedAt = 0
  let recoversFrom = 0
  let held = false
  const cuts = new Map<string, StaminaCut & { end: number }>()
  const resonance =
    members.length === 4 &&
    members.filter((m) => elements[m] === 'anemo').length >= 2
      ? ANEMO_RESONANCE_CUT
      : 0
  const dashCut = members.some((m) => DASH_CUT_KEYS.includes(m)) ? DASH_CUT : 0

  const valueAt = (t: number) =>
    held
      ? value
      : Math.min(
          STAMINA_MAX,
          value +
            Math.max(0, t - Math.max(changedAt, recoversFrom)) *
              RECOVERY_PER_FRAME
        )
  const change = (t: number, amount: number) => {
    value = Math.min(STAMINA_MAX, Math.max(0, valueAt(t) + amount))
    changedAt = t
  }
  const spend = (t: number, amount: number) => {
    if (amount <= 0) return
    change(t, -amount)
    recoversFrom = t + RECOVERY_DELAY
  }

  /** The share of a cost left after the reductions, which add up */
  const shareAt = (t: number, characterKey: CharacterKey, dash: boolean) => {
    let cut = resonance + (dash ? dashCut : 0)
    for (const c of cuts.values())
      if (
        t < c.end &&
        (dash || !c.dashOnly) &&
        (!c.member ||
          (c.member === characterKey &&
            (!c.weapon ||
              (gear.peek(c.member, c.weapon) &&
                gear.wears(c.member, c.weapon)))))
      )
        cut += c.share
    return Math.max(0, 1 - cut)
  }

  /** It ran short: whether a weapon had cut its costs so far makes another play */
  const ranShort = () => {
    for (const { member, weapon } of cuts.values())
      if (member && weapon) gear.wears(member, weapon)
  }

  /** What an action takes from the party's Stamina, reductions in: asked before it changes the state */
  const costOf = (
    characterKey: CharacterKey,
    action: RotationAction,
    t: number
  ) => {
    const dash = action.kind === 'dash'
    if (!dash && action.kind !== 'charged') return 0
    const cost =
      kits[characterKey]?.staminaCost?.(
        ctxAt(t, characterKey),
        states.get(characterKey),
        action
      ) ??
      (dash ? DASH_COST : CHARGED_COST[getCharStat(characterKey).weaponType])
    return cost * shareAt(t, characterKey, dash)
  }

  return {
    costOf,
    /** The first frame there is enough of it for an action, unless something else changes it */
    readyAt(characterKey: CharacterKey, action: RotationAction, t: number) {
      const cost = costOf(characterKey, action, t)
      if (cost <= 0) return t
      const short = neededFor(characterKey, action, cost) - valueAt(t)
      if (short <= 1e-9) return t
      ranShort()
      return (
        Math.max(t, recoversFrom) + Math.ceil(short / RECOVERY_PER_FRAME - 1e-9)
      )
    },
    /** Takes what an action costs, `frames` long */
    pay(action: RotationAction, cost: number, t: number, frames: number) {
      if (cost <= 0) return
      if (action.kind !== 'dash') return spend(t, cost)
      const end = t + Math.max(0, Math.min(DASH_FRAMES, frames) - 1)
      push(end, () => spend(end, cost))
    },
    at: (t: number, actor: CharacterKey): SimStamina => ({
      get value() {
        ranShort()
        return valueAt(t)
      },
      spend: (amount) => spend(t, amount * shareAt(t, actor, false)),
      restore: (amount) => change(t, Math.max(0, amount)),
      holdRecovery(on) {
        change(t, 0)
        held = on
      },
      cutCost: (source, cut) =>
        void cuts.set(source, { ...cut, end: t + cut.frames }),
    }),
  }
}

export type PartyStamina = ReturnType<typeof createStamina>
