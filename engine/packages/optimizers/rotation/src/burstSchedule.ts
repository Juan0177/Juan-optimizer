import type {
  RotationMember,
  RotationStep,
} from '@genshin-optimizer/engine/sim'
import {
  cadenceStart,
  parseRotation,
  rotationWords,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstEvery } from './burstPlans'
import { cleanAlternative, validateInsteadAction } from './burstRewrite'
import { memberWords } from './rotationEdits'
import type { FightStart, OpenerPlay } from './rotationFirst'
import { anyBurst, playedOut, wordParts, wordSort } from './rotationWordParts'

/** In which of a fight's first rotations each member uses their Burst */
export type BurstSchedule = Partial<Record<CharacterKey, boolean[]>>

/**
 * In which of a fight's first `rotations` members use their Bursts, as the tab plays them
 * (`everyNthBursts`): every nth rotation (`every`; 0: never) from where the first rotation played
 * before them (`opener`) leaves each one, itself one of them where it is counted
 */
export function burstSchedule(
  every: BurstEvery,
  names: readonly RotationMember[],
  { zeroEnergy, fromStart }: FightStart,
  opener: OpenerPlay | undefined,
  rotations = 6
): BurstSchedule {
  const written = opener?.text.trim()
    ? parseRotation(opener.text, names).steps
    : undefined
  // (a fight from no Energy counted from its start: the tab's own first rotation, no Bursts in it)
  const isOwn = !written && zeroEnergy && !!fromStart
  const start = isOwn ? 1 : cadenceStart(written, zeroEnergy)
  const bursts = (step: RotationStep) => anyBurst(step.actions)
  const first = isOwn || (written && opener?.counted) ? 1 : 0
  return Object.fromEntries(
    (Object.entries(every) as [CharacterKey, number][]).map(([k, n]) => [
      k,
      Array.from({ length: rotations }, (_, i) =>
        i < first
          ? !!written?.some((s) => s.characterKey === k && bursts(s))
          : n > 0 &&
            (i -
              first +
              (typeof start === 'number' ? start : (start[k] ?? 0))) %
              n ===
              0
      ),
    ])
  )
}

/** What a member may play in its Burst's place, at most */
const STAND_INS = 5
/** Its own attack strings of those, at most */
const OWN_STRINGS = 3

/** A member's attack strings in a rotation ("N3 CA", "CA", "J P"), the most played first */
function attackStrings(words: readonly string[]): string[] {
  const played = new Map<string, number>()
  words.forEach((word, i) => {
    const sort = wordSort(word)
    const [before = '', after = ''] = [words[i - 1], words[i + 1]]
    const isCut = (w: string) => /cancel/i.test(w)
    const string =
      sort === 'N'
        ? wordSort(after) === 'CA' && !isCut(after)
          ? `${word} ${after}`
          : word
        : sort === 'CA' && wordSort(before) !== 'N' && !isCut(word)
          ? word
          : sort === 'P'
            ? /^J$/i.test(before)
              ? `${before} ${word}`
              : word
            : undefined
    if (string) played.set(string, (played.get(string) ?? 0) + 1)
  })
  return [...played].sort((a, b) => b[1] - a[1]).map(([string]) => string)
}

/**
 * What a member may play in its Burst's place in the rotations without it: its own attack strings,
 * the most played first, and the usual ones where it has Charged Attacks. None for one who only
 * uses their Skill and Burst.
 */
export function burstStandIns(
  text: string,
  names: readonly RotationMember[],
  characterKey: CharacterKey
): string[] {
  const name = names.find((n) => n.characterKey === characterKey)?.name
  if (!name) return []
  const words = playedOut(
    memberWords(rotationWords(text, names), characterKey)
  ).flatMap((word) => wordParts(word, characterKey))
  const sorts = new Set(words.map(wordSort))
  const usual =
    sorts.has('N') && sorts.has('CA') ? ['N1 CA', 'N2 CA', 'N3 CA'] : []
  return [...attackStrings(words).slice(0, OWN_STRINGS), ...usual]
    .map(cleanAlternative)
    .filter(
      (string, i, all) =>
        all.indexOf(string) === i &&
        validateInsteadAction(characterKey, name, string).valid
    )
    .slice(0, STAND_INS)
}
