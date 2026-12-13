import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimContext } from './types'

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

/** The party has Accord: a Radiant Yang and a Profound Yin character (one can be both) */
export const partyHasAccord = (members: readonly CharacterKey[]) =>
  members.some(isRadiantYang) && members.some(isProfoundYin)

const GRAND_ACCORD_WINDOW = 8 * 60
const GRAND_ACCORD_DURATION = 30 * 60
const GRAND_ACCORD_COOLDOWN = 18 * 60

/**
 * Grand Accord (CHS text; the EN beta text still says "Xs"): a Radiant Yang or Profound Yin
 * character's Skill or Burst within 8 s after another character of the opposite trait used theirs
 * gives the party Grand Accord for 30 s, at most once every 18 s. Set on the caster's
 * `grandAccord` switch (any member's switch is the party's, through the sheets' tally).
 */
export function createGrandAccord(members: readonly CharacterKey[]) {
  const lastCast = new Map<CharacterKey, number>()
  let readyAt = Number.NEGATIVE_INFINITY
  const enabled = partyHasAccord(members)
  return {
    onCast(ctx: SimContext, member: CharacterKey, kind: string) {
      if (!enabled || (kind !== 'skill' && kind !== 'burst')) return
      if (!isRadiantYang(member) && !isProfoundYin(member)) return
      const t = ctx.now
      const opposite = [...lastCast].some(
        ([m, at]) =>
          m !== member &&
          t - at <= GRAND_ACCORD_WINDOW &&
          ((isRadiantYang(member) && isProfoundYin(m)) ||
            (isProfoundYin(member) && isRadiantYang(m)))
      )
      lastCast.set(member, t)
      if (!opposite || t < readyAt) return
      readyAt = t + GRAND_ACCORD_COOLDOWN
      ctx.buff(member, [member, 'grandAccord'], 'on', 0, GRAND_ACCORD_DURATION)
    },
  }
}

/** The party has Grand Accord now (any Enlightened member's switch) */
export const grandAccordActive = (ctx: SimContext) =>
  ctx.members.some((m) => ctx.hasBuff(m, [m, 'grandAccord']))
