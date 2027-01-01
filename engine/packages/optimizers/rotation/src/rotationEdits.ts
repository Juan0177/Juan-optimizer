import type {
  RotationAction,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  actionVariants,
  chargeFollows,
  isSacrificialWeapon,
  kitModels,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allTravelerKeys } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import {
  attacksWaiting,
  holdsSkill,
  normalStringLength,
  plungesOf,
  wholeSkills,
} from './rotationKit'
import {
  actionWords,
  anyBurst,
  burstUses,
  distinctWords,
  hasVisit,
  isCancel,
  perVisit,
  playOf,
  repeatOf,
  wordActions,
  wordParts,
} from './rotationWordParts'

/** Actions active attackers may get, besides those their own steps have */
const FIELD_COMMON_WORDS = [
  'N1',
  'N2',
  'N3',
  'N4',
  'CA',
  'E',
  'hE',
  'Q',
  'D',
  'J',
]

/** Actions pure off-field supports may get: no idle dashes, jumps or multi-hit NA/CA filler */
const SUPPORT_COMMON_WORDS = ['N1', 'E', 'hE', 'Q']

/** Melee weapons: a jump-plunge is theirs to play */
export const melee = (characterKey: CharacterKey) =>
  ['sword', 'claymore', 'polearm'].includes(
    getCharStat(characterKey).weaponType
  )

/** Kits whose dash is an elemental attack/infusion (alternate sprint) rather than a pure cancel */
const DASH_KIT_MEMBERS = new Set<CharacterKey>(['KamisatoAyaka', 'Mona'])

const isDash = (word: string) => /^D(?![a-z])/i.test(word)

const isJump = (word: string) => /^J(?![a-z])/i.test(word)

const isNormal = (word: string) => /^N[1-6](?![a-z])/i.test(word)

const isOptional = (word: string) => /\?/.test(word)

/** The action a word plays first or last: a group's, or a kit's two-action word's ("CA[cancel] D") */
const edgeWord = (word: string, end: 'first' | 'last'): string => {
  const group = repeatOf(word)
  const inner = group ? group.motif : wordParts(word)
  if (!inner.length || (!group && inner.length === 1)) return word
  return edgeWord(inner[end === 'first' ? 0 : inner.length - 1], end)
}

/**
 * Whether a member's Charged Attack may follow a word (undefined: the start of its step), as far as
 * the words tell: not one that surely plays something other than the Normal Attack it needs. The
 * simulation knows the rest (a string's last hit, a state that frees it, what "[Q? N1 : E]" plays).
 */
function canCharge(characterKey: CharacterKey, after: string | undefined) {
  const kit = kitModels[characterKey]
  if (!kit || kit.chargesFreely || chargeFollows(kit) === 'nothing') return true
  if (after === undefined) return false
  return /[?/]/.test(after) || !(isCancel(after) || actionOf(after))
}

/** What takes a member into the air for a Plunging Attack besides a jump */
const LEAPS: Partial<Record<CharacterKey, RegExp>> = {
  Alhaitham: /^hE(?![a-z])/i,
  Chiori: /^[th]?E(?![a-z])/i,
  Gaming: /^E(?![a-z])/i,
  KaedeharaKazuha: /^[th]?E(?![a-z])/i,
  Varesa: /^CA(?![a-z])/i,
  Venti: /^hE(?![a-z])/i,
  Xianyun: /^E(?![a-z])/i,
}

/** Whether a member's Plunging Attack may follow a word (undefined: the start of its step) */
const canPlunge = (characterKey: CharacterKey, after: string | undefined) =>
  after !== undefined &&
  (/[?/]/.test(after) || isJump(after) || !!LEAPS[characterKey]?.test(after))

/**
 * Count unplayable adjacent patterns inside a member's step or repeating group, its own groups
 * played out: consecutive Normal Attack strings without an intervening cancel (`N2 N3`, `N4 N1`,
 * `2[N3]`), back-to-back Bursts (`Q Q`, `Q Q?`), an optional action adjacent to the same action
 * (`E E?`, `Q? Q`), a Charged Attack without the Normal Attack it has to follow (Keqing's `E CA`,
 * `CA CA`), a Plunging Attack from the ground (`N3 P`), or, for a member whose Skill attacks by
 * itself (`attacksWaiting`), a dash or jump that cancels no attack (`E D`, `W3 J`): a mere wait.
 */
function countBadAdjacentWords(
  words: readonly string[],
  characterKey: CharacterKey,
  cyclic = false
): number {
  const stays = attacksWaiting(characterKey)
  const badPair = (a: string, b: string) => {
    const left = edgeWord(a, 'last')
    const right = edgeWord(b, 'first')
    if (isNormal(left) && isNormal(right)) return true
    if (stays && isCancel(right) && !attackWord(left)) return true
    const leftAct = actionOf(left)
    const rightAct = actionOf(right)
    if (leftAct === 'burst' && rightAct === 'burst') return true
    if (rightAct === 'charged' && !canCharge(characterKey, left)) return true
    if (rightAct === 'plunge' && !canPlunge(characterKey, left)) return true
    if (
      leftAct &&
      leftAct === rightAct &&
      (isOptional(left) || isOptional(right))
    )
      return true
    return false
  }
  const played = actionWords(words)
  if (!played.length) return 0
  let n = 0
  for (let k = 0; k + 1 < played.length; k++)
    if (badPair(played[k], played[k + 1])) n++
  if (cyclic) return n + Number(badPair(played[played.length - 1], played[0]))
  const first = actionOf(edgeWord(played[0], 'first'))
  if (
    (first === 'charged' && !canCharge(characterKey, undefined)) ||
    (first === 'plunge' && !canPlunge(characterKey, undefined))
  )
    n++
  return n
}

/** Count consecutive steps belonging to the same member (including across the cyclic loop back) */
export function countAdjacentSameMember(
  steps: readonly RotationWordStep[],
  loops: boolean
): number {
  const movable = loops ? steps.length - 1 : steps.length
  let n = 0
  for (let k = 0; k + 1 < movable; k++)
    if (steps[k].characterKey === steps[k + 1].characterKey) n++
  if (
    loops &&
    movable > 1 &&
    steps[0].characterKey === steps[movable - 1].characterKey
  )
    n++
  return n
}

/** The longest "N" a member's words write, inside groups too ("N3-4" reaches the 4th hit) */
const longestNormal = (words: readonly string[]): number =>
  wordActions(words).reduce(
    (most, a) =>
      a.kind === 'normal'
        ? Math.max(most, (a.from ?? 1) + (a.count ?? 1) - 1)
        : most,
    0
  )

/** The longest "N" a search may write for a member: its string, or longer if its words are */
export const normalMost = (
  characterKey: CharacterKey,
  words: readonly string[]
) => Math.max(normalStringLength(characterKey), longestNormal(words))

const FIELD_KINDS = new Set(['normal', 'charged', 'plunge'])
/** A wait in a Skill that attacks by itself is an attack each so many seconds (`attacksWaiting`) */
const WAITED_ATTACK = 0.75

/** `ofAttack` of each field attack (Normal, Charged and Plunging) in a member's words, together */
function countAttacks(
  words: readonly string[],
  characterKey: CharacterKey | undefined,
  ofAttack: (attack: RotationAction) => number
): number {
  const stays = !!characterKey && attacksWaiting(characterKey)
  let inSkill = false
  let count = 0
  for (const action of wordActions(words, characterKey)) {
    if (action.kind === 'skill') inSkill = true
    if (FIELD_KINDS.has(action.kind)) count += ofAttack(action)
    else if (action.kind === 'wait' && stays && inSkill)
      count += Math.round((action.count ?? 0) / WAITED_ATTACK)
  }
  return count
}

/**
 * The field attacks a member's words make, a group's repeats counted (with `characterKey`: those
 * its Skill makes while it waits too)
 */
export const fieldAttacks = (
  words: readonly string[],
  characterKey?: CharacterKey
) => countAttacks(words, characterKey, () => 1)

/** …and their hits: a Normal Attack string's each ("N5" is 5), any other attack's one */
export const fieldHits = (
  words: readonly string[],
  characterKey?: CharacterKey
) =>
  countAttacks(words, characterKey, ({ kind, count }) =>
    kind === 'normal' ? (count ?? 1) : 1
  )

/** A visit's field hits */
export const visitHits = perVisit(({ words, characterKey }) =>
  fieldHits(words, characterKey)
)

/** The field hits a member makes in a rotation (`fieldHits`) */
export const memberHits = (
  steps: readonly RotationWordStep[],
  key: CharacterKey
) =>
  steps.reduce(
    (n, step) => (step.characterKey === key ? n + visitHits(step) : n),
    0
  )

/** A Burst in the words, in groups and fallbacks too ("EQ/E", "tE/Q", "[Q N1]?/[N2]") */
export const hasBurst = (words: readonly string[]) =>
  anyBurst(wordActions(words))

export const memberWords = (
  steps: readonly RotationWordStep[],
  key: CharacterKey
) => steps.flatMap((s) => (s.characterKey === key ? s.words : []))

/** Who plays the rotation on the field: the member with the most field attacks, of several the one with the most hits */
export function mainMember(
  steps: readonly RotationWordStep[]
): CharacterKey | undefined {
  let main: CharacterKey | undefined
  let most = 0
  let mostHits = 0
  for (const key of new Set(steps.map((s) => s.characterKey))) {
    const n = fieldAttacks(memberWords(steps, key), key)
    const hits = memberHits(steps, key)
    if (n > most || (n === most && hits > mostHits)) {
      main = key
      most = n
      mostHits = hits
    }
  }
  return main
}

/**
 * The Normal Attack string at every other length ("N3": "N1", "N2", "N4"…): a search reaches the
 * best length in one step, inside a repeated group too, where each change counts every repeat
 */
export const otherStrings = (word: string, most = 6) => {
  const n = /^N([1-6])$/i.exec(word)
  if (!n) return []
  const hits = Number(n[1])
  return [1, 2, 3, 4, 5, 6]
    .filter((h) => h !== hits && h <= most)
    .map((h) => `N${h}`)
}

/**
 * The action a word plays whatever its options (a Charged Attack, a Skill, a plunge): another way
 * of writing it is tried in its place ("CA": "CA[beams=4]", "E": "hE", "P": "HP")
 */
function actionOf(word: string) {
  if (/^(CA|C\d*F?)(?![a-z])/i.test(word)) return 'charged'
  if (/^[th]?E(?![a-z])/i.test(word)) return 'skill'
  if (/^Q(?![a-z])/i.test(word)) return 'burst'
  if (/^[HL]?P(?![a-z])/i.test(word)) return 'plunge'
  return undefined
}

/** Whether `words[j]` is a jump immediately launching a plunge (`J HP`, `J P`) */
const isPlungeJump = (words: readonly string[], j: number) =>
  isJump(words[j]) &&
  j + 1 < words.length &&
  actionOf(edgeWord(words[j + 1], 'first')) === 'plunge'

/**
 * Whether a step's cancels (D / J) sit in meaningless delay positions: leading a step (unless an
 * alt-sprint dash), back-to-back cancels (`D D`, `D J`), or trailing a non-attack word (swap
 * already cancels skills/bursts without an extra dash/jump).
 */
function hasBadCancel(
  words: readonly string[],
  allowLeadingDash: boolean
): boolean {
  if (!words.length) return false
  if (isCancel(words[0]) && !(allowLeadingDash && isDash(words[0]))) return true
  for (let k = 0; k + 1 < words.length; k++)
    if (
      isCancel(edgeWord(words[k], 'last')) &&
      isCancel(edgeWord(words[k + 1], 'first'))
    )
      return true
  if (
    words.length > 1 &&
    isCancel(words[words.length - 1]) &&
    !attackWord(words[words.length - 2])
  )
    return true
  return false
}

const badPairs = perVisit(({ words, characterKey }) =>
  countBadAdjacentWords(words, characterKey)
)
const isBadlyCancelled = perVisit(({ words, characterKey }) =>
  hasBadCancel(words, DASH_KIT_MEMBERS.has(characterKey))
)

/**
 * Whether a rotation changed more than one word at a time (a diagnosed or compound move) is as
 * playable as the one it came from: no more unplayable pairs (`countBadAdjacentWords`), and no
 * meaningless cancel in a step it changed (`hasBadCancel`), as each single edit keeps to
 */
export function keepsPlayable(
  before: readonly RotationWordStep[],
  after: readonly RotationWordStep[]
): boolean {
  const bad = (steps: readonly RotationWordStep[]) =>
    steps.reduce((n, step) => n + badPairs(step), 0)
  return (
    bad(after) <= bad(before) &&
    after.every((step) => !isBadlyCancelled(step) || hasVisit(before, step))
  )
}

/** Whether a visit's words are as playable as those they are a change of (`keepsPlayable`) */
export function playableAs(
  words: readonly string[],
  characterKey: CharacterKey
): (next: readonly string[]) => boolean {
  const bad = countBadAdjacentWords(words, characterKey)
  const allowLeadingDash = DASH_KIT_MEMBERS.has(characterKey)
  return (next) =>
    !hasBadCancel(next, allowLeadingDash) &&
    countBadAdjacentWords(next, characterKey) <= bad
}

/**
 * A group's words one change away: one left out, two in a row swapped, a string's length, an
 * action written another way (`alternatives`)
 */
function groupEdits(
  words: readonly string[],
  characterKey: CharacterKey,
  alternatives: (word: string) => string[],
  most = 6
): string[][] {
  const out: string[][] = []
  const baseBad = countBadAdjacentWords(words, characterKey, true)
  const valid = (next: string[]) =>
    !hasBadCancel(next, false) &&
    countBadAdjacentWords(next, characterKey, true) <= baseBad
  words.forEach((word, j) => {
    if (words.length > 1 && !isPlungeJump(words, j)) {
      const next = [...words.slice(0, j), ...words.slice(j + 1)]
      if (valid(next)) out.push(next)
    }
    if (j + 1 < words.length && !isPlungeJump(words, j)) {
      const swapped = [...words]
      swapped[j] = words[j + 1]
      swapped[j + 1] = word
      if (valid(swapped)) out.push(swapped)
    }
    for (const other of [...otherStrings(word, most), ...alternatives(word)]) {
      const next = [...words.slice(0, j), other, ...words.slice(j + 1)]
      if (valid(next)) out.push(next)
    }
  })
  return out
}

/**
 * What a search may change: the members' order (`order`), a member coming back on the field or an
 * extra visit left out (`visits`), Normal, Charged and Plunging Attacks and their repeats
 * (`attacks`), the other actions and kits' ways of writing them (`actions`), and how often a
 * member uses its Burst: every rotation, when ready ("Q?", as often as the rotation plays it) or
 * not at all (`cadence`)
 */
export interface RotationEditKinds {
  order: boolean
  visits: boolean
  attacks: boolean
  actions: boolean
  cadence: boolean
}

export const allRotationEdits: RotationEditKinds = {
  order: true,
  visits: true,
  attacks: true,
  actions: true,
  cadence: true,
}

/** A word whose Bursts are used only when ready ("Q?", "Q?/N1", "Q/N4", "EQ/E", "[Q N1]?/[N2]") */
export const isOptionalBurst = (word: string) => {
  const uses = burstUses(wordActions([word]))
  return uses.length > 0 && uses.every((u) => u.optional)
}

/** A word with a Burst in it ("Q", "Q[movement=4]", "EQ/E", "[Q? N1 : N2]", "E?/Q") */
export const isBurstWord = (word: string) => hasBurst([word])

/** A field attack word, or a group of them */
const attackWord = (word: string) =>
  !!repeatOf(word) || fieldAttacks([word]) > 0

/** A Skill or Burst word: what a member comes back on the field to do */
export const visitWord = (word: string) =>
  actionOf(word) === 'skill' || /^Q(?![a-z])/i.test(word)

/**
 * The rotations one change away: two steps in a row swapped, a step moved anywhere else (a
 * support played right before the member who catches its particles), a member coming back on the
 * field for a Skill or Burst of its `vocabulary` (to refresh a buff), a member's extra visit left
 * out, a word left out (a step keeps one), two words in a row swapped, a Normal Attack string a
 * hit shorter or longer, an action written another way of the member's `vocabulary` (a Charged
 * Attack's beams, a held Skill), a group repeated once more or once less or its own words changed
 * so, or a word of the member's `vocabulary` added anywhere in its step. The last step stays last
 * when it is the loop back, and loops back to whoever plays first.
 */
export function rotationEdits(
  steps: readonly RotationWordStep[],
  vocabulary: Partial<Record<CharacterKey, string[]>>,
  kinds: RotationEditKinds = allRotationEdits
): RotationWordStep[][] {
  const out: RotationWordStep[][] = []
  const wordKind = (...words: string[]) =>
    words.some(attackWord) ? kinds.attacks : kinds.actions
  const loops = !steps[steps.length - 1]?.words.length
  const movable = loops ? steps.length - 1 : steps.length
  const withStep = (i: number, words: string[]) =>
    steps.map((s, j) => (j === i ? { ...s, words } : s))
  const tail = steps.slice(movable)
  const baseSame = countAdjacentSameMember(steps, loops)
  const pushSteps = (next: RotationWordStep[]) => {
    if (countAdjacentSameMember(next, loops) <= baseSame) out.push(next)
  }
  for (let i = 0; kinds.order && i + 1 < movable; i++) {
    const swapped = [...steps]
    swapped[i] = steps[i + 1]
    swapped[i + 1] = steps[i]
    pushSteps(swapped)
  }
  for (let i = 0; kinds.order && i < movable; i++)
    for (let j = 0; j < movable; j++) {
      if (Math.abs(i - j) <= 1) continue
      const moved = steps.slice(0, movable).filter((_, k) => k !== i)
      moved.splice(j, 0, steps[i])
      pushSteps([...moved, ...tail])
    }
  const visits = new Map<CharacterKey, number>()
  for (const s of steps.slice(0, movable))
    if (s.words.length)
      visits.set(s.characterKey, (visits.get(s.characterKey) ?? 0) + 1)
  for (let i = 0; kinds.visits && i < movable; i++)
    if ((visits.get(steps[i].characterKey) ?? 0) > 1)
      pushSteps(steps.filter((_, k) => k !== i))
  for (const [characterKey, words] of Object.entries(vocabulary) as [
    CharacterKey,
    string[],
  ][]) {
    const name = steps.find((s) => s.characterKey === characterKey)?.name
    if (!name || !kinds.visits) continue
    // (a Burst again would wait out its cooldown: only for a member that has none in the rotation)
    const bursts = hasBurst(memberWords(steps, characterKey))
    for (const word of words.filter(
      (w) => visitWord(w) && !(bursts && /^Q/i.test(w))
    ))
      for (let j = 0; j <= movable; j++) {
        if (
          steps[j - 1]?.characterKey === characterKey ||
          (j < movable && steps[j].characterKey === characterKey) ||
          (loops && j === movable && steps[0]?.characterKey === characterKey) ||
          (loops &&
            j === 0 &&
            steps[movable - 1]?.characterKey === characterKey)
        )
          continue
        pushSteps([
          ...steps.slice(0, j),
          { characterKey, name, words: [word] },
          ...steps.slice(j),
        ])
      }
  }
  steps.forEach(({ characterKey, words }, i) => {
    if (!words.length) return
    const allowLeadingDash = DASH_KIT_MEMBERS.has(characterKey)
    const bursts = hasBurst(memberWords(steps, characterKey))
    const baseBad = countBadAdjacentWords(words, characterKey)
    const most = normalMost(characterKey, memberWords(steps, characterKey))
    const own = distinctWords(vocabulary[characterKey] ?? [], characterKey)
    const alternatives = (word: string) => {
      const action = actionOf(word)
      return action
        ? own.filter(
            (other) =>
              actionOf(other) === action &&
              playOf(other, characterKey) !== playOf(word, characterKey)
          )
        : []
    }
    words.forEach((word, j) => {
      if (words.length > 1 && wordKind(word) && !isPlungeJump(words, j)) {
        const next = [...words.slice(0, j), ...words.slice(j + 1)]
        if (
          !hasBadCancel(next, allowLeadingDash) &&
          countBadAdjacentWords(next, characterKey) <= baseBad
        )
          out.push(withStep(i, next))
      }
      const replace = (as: readonly string[]) => {
        const next = [...words.slice(0, j), ...as, ...words.slice(j + 1)]
        if (
          !hasBadCancel(next, allowLeadingDash) &&
          countBadAdjacentWords(next, characterKey) <= baseBad
        )
          out.push(withStep(i, next))
      }
      for (const other of [...otherStrings(word, most), ...alternatives(word)])
        if (
          isOptionalBurst(word) !== isOptionalBurst(other)
            ? kinds.cadence
            : wordKind(word, other)
        )
          replace([other])
      const group = repeatOf(word)
      if (group && kinds.attacks) {
        const { times } = group
        for (const next of [times - 1, times + 1]) {
          if (next < 1 || next > 20) continue
          replace(next === 1 ? group.motif : [`${next}[${group.inner}]`])
        }
        for (const inner of groupEdits(
          group.motif,
          characterKey,
          alternatives,
          most
        ))
          replace([`${times}[${inner.join(' ')}]`])
      }
      if (
        j + 1 < words.length &&
        wordKind(word, words[j + 1]) &&
        !isPlungeJump(words, j)
      ) {
        const swapped = [...words]
        swapped[j] = words[j + 1]
        swapped[j + 1] = word
        if (
          !hasBadCancel(swapped, allowLeadingDash) &&
          countBadAdjacentWords(swapped, characterKey) <= baseBad
        )
          out.push(withStep(i, swapped))
      }
    })
    for (const word of own) {
      // (a Burst again would wait out its cooldown)
      if (!wordKind(word) || (bursts && isBurstWord(word))) continue
      // (a wait is for a Skill that goes on: after it)
      const from = /^W\d/i.test(word)
        ? words.findIndex((w) => actionOf(w) === 'skill') + 1 ||
          Number.POSITIVE_INFINITY
        : 0
      for (let j = from; j <= words.length; j++) {
        const next = [...words.slice(0, j), word, ...words.slice(j)]
        const cancels =
          isCancel(edgeWord(word, 'first')) || isCancel(edgeWord(word, 'last'))
        if (cancels && hasBadCancel(next, allowLeadingDash)) continue
        if (countBadAdjacentWords(next, characterKey) > baseBad) continue
        out.push(withStep(i, next))
      }
    }
  })
  // (a loop back to the member who used to play first would add a swap to them at the end)
  return loops
    ? out.map((edit) => [
        ...edit.slice(0, -1),
        { characterKey: edit[0].characterKey, name: edit[0].name, words: [] },
      ])
    : out
}

/**
 * Words kits play for their buff, particles, Nightsoul or an attack of their own beyond their role's
 * (game files and kqmsim's rotations): Xilonen's N2 fills Nightsoul and triggers her Source Samples,
 * Faruzan's (before C6), Sara's (before C2) and Yelan's Charged Attacks, Childe's walk, Wanderer's
 * optional dash, Nilou's Sword Dance, and the Charged Attacks that spend what a kit stored:
 * Columbina's with Dew, every Traveler's once per 15 s
 */
const KIT_WORDS: Partial<
  Record<CharacterKey, (constellation: number) => string[]>
> = {
  Xilonen: () => ['N2'],
  Faruzan: (c) => (c < 6 ? ['CA'] : []),
  KujouSara: (c) => (c < 2 ? ['CA'] : []),
  Yelan: () => ['CA'],
  Tartaglia: () => ['WK'],
  Wanderer: () => ['D?', 'CA'],
  Nilou: () => ['N3'],
  Columbina: () => ['CA'],
  ...Object.fromEntries(allTravelerKeys.map((key) => [key, () => ['N1 CA']])),
}

/** The plunges a melee member may add when the team has a plunger's buff (Xianyun's) */
function jumpPlunges(characterKey: CharacterKey) {
  const [usual, ...others] = plungesOf(characterKey)
  return (others.length ? others : [usual]).map((plunge) => `J ${plunge}`)
}

/** Members whose kit buffs the team's plunges */
const PLUNGE_BUFFERS: readonly CharacterKey[] = ['Xianyun']

/** Whether the team has a plunger's buff (`PLUNGE_BUFFERS`) */
export const teamPlunges = (
  team: readonly Pick<RotationWordStep, 'characterKey'>[]
) => team.some((s) => PLUNGE_BUFFERS.includes(s.characterKey))

/**
 * Each member's words to add: its own (not its waits, swaps or groups), common words appropriate
 * to its role (off-field supports get Skills, Bursts and N1 without idle dashes/jumps/multi-hit
 * combos), its kit's own ways of writing them (`actionVariants`) and words (`KIT_WORDS`), a Charged
 * Attack with the Normal Attack it has to follow ("N1 CA", one word: neither is a step alone), a
 * plunge for a member that leaps (`LEAPS`), every one for a member that plunges or a melee one in a
 * team with a plunger's buff, a held weapon's own ("E!" with a Sacrificial weapon, "CA[weakspot]"
 * with Prototype Crescent), a wait for one whose Skill attacks by itself (`attacksWaiting`). A
 * member on the field 20% of the time (`fieldShare`, as played) or with 3 field attacks counts as
 * on the field.
 */
export function rotationVocabulary(
  steps: readonly RotationWordStep[],
  constellations: Partial<Record<CharacterKey, number>> = {},
  {
    weapons = {},
    fieldShare = {},
  }: {
    weapons?: Partial<Record<CharacterKey, string>>
    fieldShare?: Partial<Record<CharacterKey, number>>
  } = {}
) {
  const vocabulary: Partial<Record<CharacterKey, string[]>> = {}
  const main = mainMember(steps)
  const onField = new Set<CharacterKey>()
  if (main) onField.add(main)
  // Secondary carries with a real multi-hit combo (>= 3 field attacks over their visits) also keep
  // full combos, while supports with 1-2 weave NAs (e.g. Shenhe hE N1 Q, Zhongli N1 hE D, Xilonen
  // E N2) stay on support vocabulary so they don't get idle dashes, jumps, or multi-hit NA/CA filler.
  for (const { characterKey } of steps)
    if (
      fieldAttacks(memberWords(steps, characterKey), characterKey) >= 3 ||
      (fieldShare[characterKey] ?? 0) >= 0.2
    )
      onField.add(characterKey)
  const plunges = teamPlunges(steps)
  for (const { characterKey, words } of steps) {
    const list = (vocabulary[characterKey] ??= [])
    const most = normalMost(characterKey, memberWords(steps, characterKey))
    const ownPlunges = words.some((w) => actionOf(w) === 'plunge')
      ? plungesOf(characterKey)
      : []
    const common = onField.has(characterKey)
      ? FIELD_COMMON_WORDS
      : DASH_KIT_MEMBERS.has(characterKey)
        ? [...SUPPORT_COMMON_WORDS, 'D']
        : SUPPORT_COMMON_WORDS
    for (const word of [
      ...words,
      ...common.filter(
        (w) =>
          (w !== 'hE' || holdsSkill(characterKey)) && longestNormal([w]) <= most
      ),
      ...actionVariants(characterKey, constellations[characterKey]),
      ...ownPlunges,
    ])
      if (
        !list.includes(word) &&
        !repeatOf(word) &&
        !/^(w|entry|swap)/i.test(word)
      )
        list.push(word)
    const weapon = weapons[characterKey]
    const kit = kitModels[characterKey]
    for (const word of [
      ...(list.includes('CA') && kit && chargeFollows(kit) !== 'nothing'
        ? ['N1 CA']
        : []),
      ...(KIT_WORDS[characterKey]?.(constellations[characterKey] ?? 0) ?? []),
      wholeSkills(characterKey, ['E']).join(' '),
      ...(LEAPS[characterKey] ? ['P'] : []),
      ...(plunges && onField.has(characterKey) && melee(characterKey)
        ? jumpPlunges(characterKey)
        : []),
      ...(isSacrificialWeapon(weapon) ? ['E!'] : []),
      ...(weapon === 'PrototypeCrescent' ? ['CA[weakspot]'] : []),
      ...(attacksWaiting(characterKey) ? ['W0.5'] : []),
    ])
      if (!list.includes(word)) list.push(word)
  }
  return vocabulary
}

/**
 * Which rotations a search keeps to, from the one it starts from: the main DPS (`mainMember`)
 * keeps its Burst (unless its cadence may change, `cadence`) and at least half its field hits
 * (`fieldHits`), and no other member takes more than 2 field hits over its own, so the team's
 * plan stays the same
 */
export function rotationGuard(
  seed: readonly RotationWordStep[],
  { cadence = false }: { cadence?: boolean } = {}
) {
  const main = mainMember(seed)
  const mainWords = main ? memberWords(seed, main) : []
  const needBurst = hasBurst(mainWords) && !cadence
  const needHits = Math.ceil(fieldHits(mainWords, main) / 2)
  const most = new Map(
    [...new Set(seed.map((s) => s.characterKey))].map((k) => [
      k,
      fieldHits(memberWords(seed, k), k) + 2,
    ])
  )
  return (steps: readonly RotationWordStep[]) => {
    for (const [key, limit] of most) {
      const words = memberWords(steps, key)
      if (key === main) {
        if (needBurst && !hasBurst(words)) return false
        if (fieldHits(words, key) < needHits) return false
      } else if (fieldHits(words, key) > limit) return false
    }
    return true
  }
}
