import type { RotationAction } from '@genshin-optimizer/engine/sim'
import { compactText, patienceText } from '@genshin-optimizer/engine/sim'

/** An optional action's alternative, as written ("/N3", several in brackets: "/[OUT0.8 E]") */
const otherwiseCode = (a: RotationAction): string => {
  const codes = (a.otherwise ?? [])
    .filter((x) => x.inGroup === undefined)
    .map(actionCode)
  if (!codes.length) return ''
  return codes.length > 1 ? `/[${codes.join(' ')}]` : `/${codes[0]}`
}

/** Gaming's Suanni Man Chai walk back ("[man_chai_delay=40]") */
const manChaiCode = (a: RotationAction): string =>
  a.manChaiDelay !== undefined ? `[man_chai_delay=${a.manChaiDelay}]` : ''

/** Its written movement ("[movement=4]") */
const movementCode = (a: RotationAction): string =>
  a.movement !== undefined ? `[movement=${a.movement}]` : ''

/** How often it is played ("[every=2]") */
const everyCode = (a: RotationAction): string =>
  a.every ? `[every=${a.every}]` : ''

/** "?", with how long it is waited for ("?1", "?20f") */
const optionalCode = ({ optional, patience }: RotationAction): string =>
  optional ? `?${patience ? patienceText(patience) : ''}` : ''

/** An action as the writer's short code */
export const actionCode = (a: RotationAction): string => {
  switch (a.kind) {
    case 'skill':
      return `${a.hold ? 'hE' : 'E'}${a.stacks ? `[stacks=${a.stacks}]` : ''}${a.recast ? '[recast]' : ''}${a.foresight ? `[foresight=${a.foresight}]` : ''}${movementCode(a)}${everyCode(a)}${a.assumeReset ? '!' : optionalCode(a)}${otherwiseCode(a)}`
    case 'burst':
      return `Q${manChaiCode(a)}${movementCode(a)}${everyCode(a)}${optionalCode(a)}${otherwiseCode(a)}`
    case 'dash':
      return `D${movementCode(a)}${everyCode(a)}${optionalCode(a)}${otherwiseCode(a)}`
    default:
      return `${baseCode(a)}${movementCode(a)}${everyCode(a)}`
  }
}

/** An action's short code without its movement */
const baseCode = (a: RotationAction): string => {
  switch (a.kind) {
    case 'normal':
      return a.from
        ? `N${a.from}-${a.from + (a.count ?? 1) - 1}`
        : `N${a.count ?? 1}`
    case 'charged':
      // (every setting it has: Chasca's "CA[bullets=4][weakspot]")
      return a.spins
        ? `C${a.spins}${a.final ? 'F' : ''}`
        : `CA${a.beams ? `[beams=${a.beams}]` : ''}${a.bullets ? `[bullets=${a.bullets}]` : ''}${a.beacons ? `[beacons=${a.beacons}]` : ''}${a.weakspot ? '[weakspot]' : ''}${a.ground ? '[ground]' : ''}${a.cancel ? '[cancel]' : ''}`
    case 'plunge':
      return `${a.height === 'high' ? 'HP' : a.height === 'low' ? 'LP' : 'P'}${
        a.collision
          ? a.collision === 1
            ? '[collision]'
            : `[collision=${a.collision}]`
          : ''
      }${manChaiCode(a)}`
    case 'jump':
      return 'J'
    case 'wait': {
      // (as written when it reads well: W90f, W1.5; else seconds to 2 decimals, never 0.0166…)
      const seconds = a.count ?? 0
      const frames = Math.round(seconds * 60)
      if (a.outOfRange)
        return /^OUT\d+(\.\d{1,2})?f?$/i.test(a.text ?? '')
          ? a.text
          : `OUT${+seconds.toFixed(2)}`
      if (a.walk)
        return /^WK(\d+(\.\d{1,2})?f?)?$/i.test(a.text ?? '')
          ? a.text
          : `WK${frames}f`
      return /^W\d+(\.\d{1,2})?f?$/i.test(a.text ?? '')
        ? a.text
        : Math.abs(frames - seconds * 60) < 1e-6 && frames % 6
          ? `W${frames}f`
          : `W${+seconds.toFixed(2)}`
    }
    default:
      return a.text
  }
}

/** A step's written actions, word by word: a bracketed group ("[Q? N1 : N2]", "2[N4E]") is one */
export function writtenWords(written: string) {
  const words: string[] = []
  let depth = 0
  let word = ''
  // (spaced the parser's way first: "Q / N2" is one word)
  for (const c of compactText(written)) {
    if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') depth = Math.max(0, depth - 1)
    if (/\s/.test(c) && !depth) {
      if (word) words.push(word)
      word = ''
    } else word += c
  }
  if (word) words.push(word)
  return words
}
