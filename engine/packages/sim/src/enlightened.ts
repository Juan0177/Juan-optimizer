import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { KitModel, SimContext } from './types'

declare const __GO_BETA_KITS__: boolean
/** 7.4 beta kit updates are on in beta builds, off in the released-only build (GO_RELEASED=1) */
export const betaKits =
  typeof __GO_BETA_KITS__ === 'undefined' ? true : __GO_BETA_KITS__

/**
 * Enlightened characters (7.4 beta Liyue kits) and their type. The simulator takes each one's
 * Enlightenment quest as done (the sheets' `lockEnlightened` switch): their upgraded talents apply
 * alone, Accord with a Radiant Yang and a Profound Yin character in the party (the sheets' tallies).
 */
export const ENLIGHTENED_TYPES: Partial<
  Record<CharacterKey, 'yang' | 'yin' | 'both'>
> = {
  Chongyun: 'yang',
  Ganyu: 'yang',
  HuTao: 'yang',
  Keqing: 'yang',
  Xiao: 'yang',
  Yanfei: 'yang',
  Shenhe: 'yin',
  Xianyun: 'yin',
  Yelan: 'yin',
  Qingping: 'yin',
  Pingmo: 'both',
  Zhongli: 'both',
}

export const ENLIGHTENED_CHARACTERS = (
  Object.keys(ENLIGHTENED_TYPES) as CharacterKey[]
).filter(() => betaKits)

export const isRadiantYang = (k: CharacterKey) =>
  betaKits &&
  (ENLIGHTENED_TYPES[k] === 'yang' || ENLIGHTENED_TYPES[k] === 'both')
export const isProfoundYin = (k: CharacterKey) =>
  betaKits &&
  (ENLIGHTENED_TYPES[k] === 'yin' || ENLIGHTENED_TYPES[k] === 'both')

/**
 * The party has Accord: at least two Enlightened characters, a Radiant Yang and a Profound Yin one
 * between them (one that is both does not have it alone)
 */
export const partyHasAccord = (members: readonly CharacterKey[]) =>
  members.filter((m) => isRadiantYang(m) || isProfoundYin(m)).length >= 2 &&
  members.some(isRadiantYang) &&
  members.some(isProfoundYin)

const GRAND_ACCORD_WINDOW = 8 * 60
const GRAND_ACCORD_DURATION = 30 * 60
const GRAND_ACCORD_COOLDOWN = 18 * 60
/** A cast counts 0.03 s after a Skill's start or the point of a Burst its files name */
const GRAND_ACCORD_CAST_DELAY = 2
/**
 * Bursts that count before they can be cancelled (as the others do): Yanfei's at the end of the
 * state before its hit, Keqing's at 95% of that one (56 frames), Pingmo's at 92% of the state its
 * hit ends (78 frames)
 */
const BURST_COUNTS_AT: Partial<Record<CharacterKey, number>> = {
  Keqing: 53,
  Pingmo: 72,
  Yanfei: 24,
}

/**
 * Grand Accord (game files: ConfigAbility_Team's TeamAbility_LydwtSkill): a Radiant Yang or
 * Profound Yin character's Skill or Burst within 8 s after another character of the opposite trait
 * used theirs gives the party Grand Accord for 30 s, at most once every 18 s (a cast in those 18 s
 * does not count for the next). Set on the caster's `grandAccord` switch (any member's switch is
 * the party's, through the sheets' tally).
 */
export function createGrandAccord(
  members: readonly CharacterKey[],
  kits: Partial<Record<CharacterKey, KitModel>>,
  states: ReadonlyMap<CharacterKey, unknown>
) {
  const casts = new Map<CharacterKey, number>()
  let readyAt = Number.NEGATIVE_INFINITY
  const enabled = partyHasAccord(members)
  const opposite = (a: CharacterKey, b: CharacterKey) =>
    (isRadiantYang(a) && isProfoundYin(b)) ||
    (isProfoundYin(a) && isRadiantYang(b))
  const count = (ctx: SimContext, member: CharacterKey) => {
    const paired = [...casts].some(
      ([m, at]) =>
        m !== member &&
        ctx.now - at <= GRAND_ACCORD_WINDOW &&
        opposite(member, m)
    )
    if (!paired) {
      casts.set(member, ctx.now)
      return
    }
    casts.clear()
    readyAt = ctx.now + GRAND_ACCORD_COOLDOWN
    ctx.buff(member, [member, 'grandAccord'], 'on', 0, GRAND_ACCORD_DURATION)
    for (const m of members) kits[m]?.onGrandAccord?.(ctx, states.get(m))
  }
  return {
    /** A member acts; `cancel`: the earliest frame its action can be cancelled */
    onCast(
      ctx: SimContext,
      member: CharacterKey,
      kind: string,
      cancel: number
    ) {
      if (!enabled || (kind !== 'skill' && kind !== 'burst')) return
      if (!isRadiantYang(member) && !isProfoundYin(member)) return
      const end = kind === 'burst' ? (BURST_COUNTS_AT[member] ?? cancel) : 0
      ctx.at(end, (c) => {
        if (c.now >= readyAt)
          c.at(GRAND_ACCORD_CAST_DELAY, (c2) => count(c2, member))
      })
    },
  }
}

/** The switches Grand Accord is on: only the members' Skills and Bursts turn them on */
export const grandAccordSwitches = (members: readonly CharacterKey[]) =>
  partyHasAccord(members)
    ? members
        .filter((m) => isRadiantYang(m) || isProfoundYin(m))
        .map((owner) => ({ owner, path: [owner, 'grandAccord'] }))
    : []

/** The party has Grand Accord now (any Enlightened member's switch) */
export const grandAccordActive = (ctx: SimContext) =>
  ctx.members.some((m) => ctx.hasBuff(m, [m, 'grandAccord']))
