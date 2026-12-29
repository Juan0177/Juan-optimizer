import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMove } from './rotationCandidate'
import type { RotationEditKinds } from './rotationEdits'
import {
  hasBurst,
  isBurstWord,
  memberWords,
  normalMost,
  otherStrings,
  playableAs,
  visitWord,
} from './rotationEdits'
import type { KitPlayer } from './rotationKit'
import { burstsWhenReady, oneStrings, shortBursts } from './rotationKit'
import { actionWords, isCancel, repeatOf, wordSort } from './rotationWordParts'
import { wrapped } from './rotationWriting'

/*
 * What single words can't change: a repeated combo is one word to them, whatever is changed in it
 * is in every copy
 */

/** A Skill or Burst is played this many actions sooner or later at most */
const MOVED = 4

/** A jump and its plunge, one word ("J HP") */
const isJumpPlunge = (word: string) => /^J [HL]?P(?![a-z])/i.test(word)

/** A visit's actions, a word each: which are in a repeated combo, and before which it goes on */
interface WrittenOut {
  actions: string[]
  repeated: boolean[]
  inside: boolean[]
}

function writtenOut(words: readonly string[]): WrittenOut {
  const out: WrittenOut = { actions: [], repeated: [], inside: [] }
  for (const word of words) {
    const isGroup = !!repeatOf(word)
    actionWords([word]).forEach((action, i) => {
      out.actions.push(action)
      out.repeated.push(isGroup)
      out.inside.push(isGroup && i > 0)
    })
  }
  return out
}

/** A visit's actions with a change of them: its sort, and the action it comes after */
interface WovenChange {
  sort: string
  after?: string
  actions: string[]
}

/** A word between two actions of a repeated combo, or in place of the dash between two copies */
function* addedInside(
  { actions, repeated, inside }: WrittenOut,
  word: string
): Generator<WovenChange> {
  for (let i = 1; i <= actions.length; i++) {
    const last = i - 1
    const isAfterDash = isCancel(actions[last]) && repeated[last]
    if (!(inside[i] || isAfterDash) || isCancel(actions[i] ?? '')) continue
    const from = isAfterDash ? last : i
    yield {
      sort: `+${wordSort(word)}`,
      after: actions[from - 1],
      actions: [...actions.slice(0, from), word, ...actions.slice(i)],
    }
  }
}

/** A word at the end of each copy of a repeated combo, in place of its dash where it has one */
function* addedToEach(
  words: readonly string[],
  word: string
): Generator<WovenChange> {
  for (const [i, own] of words.entries()) {
    const group = repeatOf(own)
    if (!group) continue
    const { motif, times } = group
    const last = motif[motif.length - 1]
    const each = [...(isCancel(last) ? motif.slice(0, -1) : motif), word]
    yield {
      sort: `+${wordSort(word)} each`,
      after: each[each.length - 2],
      actions: actionWords([
        ...words.slice(0, i),
        ...Array.from({ length: times }, () => each).flat(),
        ...words.slice(i + 1),
      ]),
    }
  }
}

/**
 * Each Skill and Burst left out of a repeated combo, or sooner or later; a Skill with the attacks
 * that lead up to it once more, and once less
 */
function* playedOtherwise({
  actions,
  repeated,
}: WrittenOut): Generator<WovenChange> {
  let from = 0
  for (const [i, word] of actions.entries()) {
    if (!visitWord(word)) continue
    const sort = wordSort(word)
    if (i > from && !isBurstWord(word)) {
      const [head, tail] = [actions.slice(0, from), actions.slice(i + 1)]
      const part = actions.slice(from, i + 1)
      const more = [...head, ...part, ...part, ...tail]
      yield { sort: '+N E', after: word, actions: more }
      const less = [...head, ...tail]
      yield { sort: '-N E', after: actions[from - 1], actions: less }
    }
    from = i + 1
    const rest = [...actions.slice(0, i), ...actions.slice(i + 1)]
    if (repeated[i])
      yield { sort: `-${sort}`, after: actions[i - 1], actions: rest }
    const most = Math.min(rest.length, i + MOVED)
    for (let to = Math.max(0, i - MOVED); to <= most; to++)
      if (to !== i)
        yield {
          sort: `${sort} moved`,
          after: rest[to - 1],
          actions: [...rest.slice(0, to), word, ...rest.slice(to)],
        }
  }
}

/**
 * The Skills and Bursts a visit starts with, and its attacks after them: a Skill is left out of
 * those with the Burst it leads to, a dash in their place
 */
function attacksOf(actions: readonly string[]) {
  const start = actions.findIndex((word) => !visitWord(word))
  const lead = start < 0 ? [...actions] : actions.slice(0, start)
  const attacks: string[] = []
  let used = ''
  let isCut = false
  for (const word of actions.slice(lead.length)) {
    const own = visitWord(word) ? wordSort(word) : ''
    if (own === 'E' || (own === 'Q' && used === 'E')) {
      used = own
      isCut = true
      continue
    }
    const before = attacks[attacks.length - 1]
    if (isCut && before && ![before, word].some(isCancel) && !own)
      attacks.push('D')
    if (own) used = own
    isCut = false
    attacks.push(word)
  }
  return { lead, attacks }
}

/**
 * The short Burst once more where it is ready and the visit has none for it (`shortBursts`), and
 * whenever the visit's attacks leave its Skill ready to make it so (`burstsWhenReady`)
 */
function* moreShortBursts(
  { actions }: WrittenOut,
  player: KitPlayer
): Generator<WovenChange> {
  for (const i of shortBursts(player, actions) ?? [])
    yield {
      sort: '+short Q',
      after: actions[i],
      actions: [...actions.slice(0, i + 1), 'Q', ...actions.slice(i + 1)],
    }
  const { lead, attacks } = attacksOf(actions)
  const all = burstsWhenReady(player, lead, attacks)
  if (all && all.join(' ') !== actions.join(' '))
    yield { sort: 'short Q each', actions: all }
}

/** A Normal Attack string another length wherever a visit has it */
function* otherLengths(
  words: readonly string[],
  { actions }: WrittenOut,
  characterKey: CharacterKey
): Generator<WovenChange> {
  for (const string of new Set(actions)) {
    const own = words.filter((w) => actionWords([w]).includes(string))
    if (own.length < 2) continue
    for (const other of otherStrings(string, normalMost(characterKey, words)))
      yield {
        sort: 'N each',
        actions: actions.map((w) => (w === string ? other : w)),
      }
  }
}

/**
 * The rotations one change inside a repeated combo away: a Skill, Burst or jump-plunge of the
 * member's `vocabulary` between two of its copies or in each ("4[N3 CA]": "2[N3 CA] E 2[N3 CA]",
 * "4[N3 CA E]"); a Skill or Burst that is there left out, or played sooner or later; a Skill and the
 * attacks up to it once more or once less ("N4 E N2 E": "N4 E 2[N2 E]"); a short Burst where it is
 * ready, and whenever it can be; and a Normal Attack string another length wherever the visit has it
 */
export function wovenEdits(
  steps: readonly RotationWordStep[],
  {
    main,
    vocabulary,
    kinds,
    constellations = {},
  }: {
    main: CharacterKey
    vocabulary: Partial<Record<CharacterKey, string[]>>
    kinds: RotationEditKinds
    constellations?: Partial<Record<CharacterKey, number>>
  }
): RotationMove[] {
  const team = [...new Set(steps.map((s) => s.characterKey))].sort()
  return steps.flatMap((step, at) => {
    const { characterKey, words } = step
    const own = writtenOut(words)
    if (!own.actions.length) return []
    const bursts = hasBurst(memberWords(steps, characterKey))
    const woven = (vocabulary[characterKey] ?? []).filter(
      (word) =>
        isJumpPlunge(word) ||
        (visitWord(word) && !(bursts && isBurstWord(word)))
    )
    const whose = characterKey === main ? 'main' : 'support'
    const isPlayable = playableAs(own.actions, characterKey)
    const isLong = own.actions.length > 2
    return [
      ...(kinds.actions && isLong
        ? [
            ...woven.flatMap((word) => [
              ...addedInside(own, word),
              ...addedToEach(words, word),
            ]),
            ...playedOtherwise(own),
          ]
        : []),
      ...(kinds.actions
        ? moreShortBursts(own, {
            characterKey,
            constellation: constellations[characterKey] ?? 0,
            team,
          })
        : []),
      ...(kinds.attacks && isLong
        ? otherLengths(words, own, characterKey)
        : []),
    ].flatMap(({ sort, after, actions }) => {
      const next = oneStrings(actions, characterKey)
      if (!isPlayable(next)) return []
      return {
        steps: steps.map((s, i) =>
          i === at ? { ...s, words: wrapped(next) } : s
        ),
        sort: `${whose} ${sort}`,
        place: `${characterKey} ${after === undefined ? '' : wordSort(after)}`,
      }
    })
  })
}

/** A member's visits with more of its short Burst (`moreShortBursts`), one of them at a time */
export const shortBurstEdits = (
  steps: readonly RotationWordStep[],
  player: KitPlayer
): RotationWordStep[][] =>
  steps.flatMap((step, at) =>
    step.characterKey === player.characterKey
      ? [...moreShortBursts(writtenOut(step.words), player)].map(
          ({ actions }) =>
            steps.map((s, i) =>
              i === at
                ? { ...s, words: wrapped(oneStrings(actions, s.characterKey)) }
                : s
            )
        )
      : []
  )
