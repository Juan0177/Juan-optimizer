import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  equal,
  greaterEq,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'

declare const __GO_BETA_KITS__: boolean
/**
 * 7.4 beta kit updates (the Liyue Enlightenment upgrades) are on in beta builds; the released-only
 * build (GO_RELEASED=1) defines this false, so live characters keep their live kits there.
 */
export const betaKits =
  typeof __GO_BETA_KITS__ === 'undefined' ? true : __GO_BETA_KITS__

export type EnlightenedType = 'yang' | 'yin' | 'both'

/** Enlightened characters (7.4 beta) and their type, from each Enlightenment passive's text */
export const enlightenedTypes = {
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
} as const satisfies Partial<Record<CharacterKey, EnlightenedType>>

/**
 * The Enlightenment nodes of one character:
 * - `isEnlightened`: its Enlightenment quest is done (the `lockEnlightened` switch, on its
 *   lockedPassive); the upgraded talent texts and every Enlightened effect hang on it
 * - `accord`: Enlightened and the party has a Radiant Yang and a Profound Yin character
 * - `noAccord`: Enlightened, but the party lacks one of the two (no Accord, no Grand Accord)
 * - `canGrandAccord`: Enlightened, and two Enlightened members can pair for Grand Accord (a
 *   Radiant Yang and a Profound Yin character between them: Zhongli or Pingmo alone has Accord,
 *   not Grand Accord, as the game pairs casts of two different members)
 * - `grandAccord`: the party has Grand Accord (any Enlightened member's `grandAccord` switch, with
 *   such a pair in the party); lasts 30 s in game
 * - `flags`: for the character's `dataObjForCharacterSheet(..., { flags })`
 *
 * Effects that reach other members check the receiver with `target.flags.isEnlightened`.
 */
export function enlightened(key: CharacterKey, type: EnlightenedType) {
  const [condEnlightenedPath, condEnlightened] = cond(key, 'lockEnlightened')
  const isEnlightened: NumNode = betaKits
    ? equal(condEnlightened, 'on', 1)
    : constant(0)
  const [condGrandAccordPath, condGrandAccord] = cond(key, 'grandAccord')
  const yinYang = (n: NumNode) =>
    greaterEq(tally.radiantYang, 1, greaterEq(tally.profoundYin, 1, n))
  const accord = equal(isEnlightened, 1, yinYang(constant(1)))
  const noAccord = equal(isEnlightened, 1, equal(accord, 0, 1))
  const pair = (n: NumNode) => greaterEq(tally.enlightened, 2, yinYang(n))
  const canGrandAccord = equal(isEnlightened, 1, pair(constant(1)))
  const grandAccord = greaterEq(tally.grandAccord, 1, pair(constant(1)))
  return {
    condEnlightenedPath,
    condEnlightened,
    isEnlightened,
    condGrandAccordPath,
    condGrandAccord,
    accord,
    noAccord,
    canGrandAccord,
    grandAccord,
    flags: {
      isEnlightened,
      isRadiantYang: type === 'yin' ? constant(0) : isEnlightened,
      isProfoundYin: type === 'yang' ? constant(0) : isEnlightened,
      grandAccord: equal(isEnlightened, 1, equal(condGrandAccord, 'on', 1)),
    },
  }
}

/** The receiver of a team buff is Enlightened (its own quest switch) */
export const targetEnlightened = (n: NumNode) =>
  equal(target.flags.isEnlightened, 1, n)
