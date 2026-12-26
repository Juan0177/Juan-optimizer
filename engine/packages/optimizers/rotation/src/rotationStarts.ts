import type {
  RotationMember,
  RotationTemplate,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import {
  chargeFollows,
  kitModels,
  rotationTemplates,
  rotationWords,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMove } from './rotationCandidate'
import {
  countAdjacentSameMember,
  fieldHits,
  hasBurst,
  holdsSkill,
  isBurstWord,
  memberWords,
  normalStringLength,
} from './rotationEdits'
import { plainBurst } from './rotationMacroEdits'
import { rewriteBurstWord } from './rotationScenarios'
import { repeatOf, roughSeconds } from './rotationWordParts'

/*
 * The rotations a search starts from with nothing written: each member's usual visits to the field,
 * as the templates write them or as any kit plays them, put together around the main DPS's turn
 */

/** What a team's members may do on the field as whole visits */
export interface RotationParts {
  main: CharacterKey
  members: readonly RotationMember[]
  /** Each support's visits, the usual one first */
  visits: ReadonlyMap<CharacterKey, readonly RotationWordStep[]>
  /** The main DPS's turns as its templates write them */
  turns: readonly RotationWordStep[]
  /** What else its turn may start with, the usual one first… */
  leads: readonly RotationWordStep[]
  /** …and go on with: its kit's combos, each for about as long */
  combos: readonly RotationWordStep[]
}

/** Every support's visits, whatever its templates have */
const PLAIN_VISITS = ['E Q', 'Q E', 'E', 'Q']
const HELD_VISITS = ['hE Q', 'hE']
/** What the main DPS's turn starts with, before its combo, the usual one first */
const LEADS = ['E Q', 'Q E', 'E', 'Q']
const HELD_LEAD = 'hE Q'
/** A main DPS's turn made of its kit's combos lasts about this long, seconds */
const TURN_SECONDS = 11
const MOST_REPEATS = 20

const isSkill = (word: string) => /^[th]?E(?![a-z])/i.test(word)
/** A Skill or Burst: what a visit to the field is for */
const isLead = (word: string) => isSkill(word) || /^Q(?![a-z])/i.test(word)

const bySteps = (steps: readonly RotationWordStep[]) =>
  steps.map((s) => `${s.characterKey} ${s.words.join(' ')}`).join(' > ')

/** Things in the order of how many there are of each, the most first (`key`: what tells them apart) */
function mostCommon<T>(items: readonly T[], key: (item: T) => string): T[] {
  const counts = new Map<string, { item: T; count: number }>()
  for (const item of items) {
    const own = counts.get(key(item))
    if (own) own.count++
    else counts.set(key(item), { item, count: 1 })
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ item }) => item)
}

/** A template's first rotation (some write a few in a row, Bursts taking turns) */
function firstRotation({ text, members, rotations = 1 }: RotationTemplate) {
  const names = members.map((k) => ({ characterKey: k, name: k }))
  const steps = rotationWords(text, names).filter((s) => s.words.length)
  return steps.slice(0, Math.round(steps.length / rotations))
}

/**
 * A support's visits in the templates, its usual ones first: of each template the one with its
 * Burst, with its Skill before it where that has a visit of its own ("Bennett E" before others,
 * then "Bennett Q")
 */
function templateVisits(
  characterKey: CharacterKey,
  templates: readonly RotationTemplate[]
): string[][] {
  const usual: string[][] = []
  const all: string[][] = []
  for (const template of templates) {
    if (
      template.characterKey === characterKey ||
      !template.members.includes(characterKey)
    )
      continue
    const own = firstRotation(template).flatMap((s) =>
      s.characterKey === characterKey ? [s.words] : []
    )
    if (!own.length) continue
    const burst = own.find((words) => hasBurst(words))
    const skill = own.find((words) => words.some(isSkill))
    usual.push(
      burst && skill && !burst.some(isSkill)
        ? [...skill, ...burst]
        : (burst ?? own[0])
    )
    all.push(...own)
  }
  const key = (words: string[]) => words.join(' ')
  return [...mostCommon(usual, key), ...mostCommon(all, key)]
}

/**
 * The combos any kit may repeat on the field: its Normal Attack strings and Charged Attacks, the
 * usual ones first
 */
function combos(characterKey: CharacterKey): string[] {
  const length = normalStringLength(characterKey)
  const kit = kitModels[characterKey]
  const strings = (...hits: number[]) => hits.filter((n) => n <= length)
  return [
    ...new Set([
      `N${length} D`,
      `N${Math.min(3, length)} CA`,
      'N1 CA',
      ...(!kit || chargeFollows(kit) === 'nothing' ? ['CA'] : []),
      ...strings(1, 2, 3, 4).flatMap((n) => [`N${n} CA`, `N${n} CA D`]),
      ...strings(2, 3, 4, 5, 6).map((n) => `N${n} D`),
      `N${length}`,
    ]),
  ]
}

/** What a team may play on the field, member by member, with `main` as its main DPS */
export function rotationParts(
  members: readonly RotationMember[],
  main: CharacterKey,
  templates: readonly RotationTemplate[] = rotationTemplates
): RotationParts {
  const visit = (characterKey: CharacterKey, words: string | string[]) => {
    const { name } = members.find((m) => m.characterKey === characterKey)!
    const text = typeof words === 'string' ? words : words.join(' ')
    const [step] = rotationWords(`${name} ${text}`, members)
    return step?.characterKey === characterKey && step.words.length
      ? [step]
      : []
  }
  const once = (steps: RotationWordStep[]) => [
    ...new Map(steps.map((s) => [s.words.join(' '), s])).values(),
  ]
  const visits = new Map<CharacterKey, RotationWordStep[]>()
  for (const { characterKey } of members)
    if (characterKey !== main)
      visits.set(
        characterKey,
        once(
          [
            ...templateVisits(characterKey, templates),
            ...PLAIN_VISITS,
            ...(holdsSkill(characterKey) ? HELD_VISITS : []),
          ].flatMap((words) => visit(characterKey, words))
        )
      )
  const written = templates
    .filter((t) => t.characterKey === main)
    .flatMap((t) => {
      const steps = firstRotation(t)
      return steps[mainTurn(steps, main)] ?? []
    })
  const left = TURN_SECONDS - roughSeconds(LEADS[0].split(' '))
  const repeated = (combo: string) => {
    const times = Math.round(left / roughSeconds(combo.split(' ')))
    return times > 1 ? `${Math.min(MOST_REPEATS, times)}[${combo}]` : combo
  }
  return {
    main,
    members,
    visits,
    turns: once(written.flatMap((s) => visit(main, s.words))),
    leads: once(
      [...LEADS, ...(holdsSkill(main) ? [HELD_LEAD] : [])].flatMap((lead) =>
        visit(main, lead)
      )
    ),
    combos: once(combos(main).flatMap((combo) => visit(main, repeated(combo)))),
  }
}

/** Steps with one member's in a row as one */
export function joined(steps: readonly RotationWordStep[]): RotationWordStep[] {
  const out: RotationWordStep[] = []
  for (const step of steps) {
    const last = out[out.length - 1]
    if (last?.characterKey === step.characterKey)
      out[out.length - 1] = { ...last, words: [...last.words, ...step.words] }
    else out.push(step)
  }
  return out
}

/**
 * A rotation with a member's visits in a row written as the one visit they play as, its loop back
 * kept (the same steps when there are none)
 */
export function oneVisitEach(steps: RotationWordStep[]): RotationWordStep[] {
  const last = steps[steps.length - 1]
  const visits = last?.words.length ? steps : steps.slice(0, -1)
  const inRow = visits.some(
    (step, i) => step.characterKey === visits[i - 1]?.characterKey
  )
  if (!inRow) return steps
  return last.words.length ? joined(visits) : [...joined(visits), last]
}

/** Steps as a rotation that loops back to whoever plays first; one member's in a row are joined */
export function looped(steps: readonly RotationWordStep[]): RotationWordStep[] {
  const played = joined(steps)
  const [{ characterKey, name }] = played
  return [...played, { characterKey, name, words: [] }]
}

/**
 * A rotation that needs less Energy Recharge of `members`, whose builds can't reach what it does:
 * their Bursts used when ready, or left out where they are already (a member who came on the field
 * for nothing else plays the Skill). Undefined: they have none
 */
export function withFewerBursts(
  steps: readonly RotationWordStep[],
  members: readonly CharacterKey[]
): RotationWordStep[] | undefined {
  if (!members.some((key) => hasBurst(memberWords(steps, key))))
    return undefined
  const eased = steps.map((step) => ({
    ...step,
    words: !members.includes(step.characterKey)
      ? step.words
      : step.words.flatMap((word) =>
          plainBurst(word, step.characterKey)
            ? [`${word}?`]
            : isBurstWord(word)
              ? rewriteBurstWord(word, step.characterKey, {
                  cadence: 0,
                  own: true,
                })
              : [word]
        ),
  }))
  const played = eased.flatMap((step, i) =>
    step.words.length
      ? [step]
      : steps[i].words.length && !memberWords(eased, step.characterKey).length
        ? [{ ...step, words: ['E'] }]
        : []
  )
  return steps[steps.length - 1]?.words.length ? joined(played) : looped(played)
}

function* permutations<T>(items: readonly T[]): Generator<T[]> {
  if (!items.length) yield []
  for (const [i, item] of items.entries())
    for (const rest of permutations(items.filter((_, j) => j !== i)))
      yield [item, ...rest]
}

/**
 * A template of the main DPS played by this team: the members both have as the template plays them,
 * the others' usual visits in place of those it has instead, each way round
 */
function asTeamPlays(
  template: RotationTemplate,
  { members, visits }: RotationParts
): RotationWordStep[][] {
  const steps = firstRotation(template)
  const nameOf = new Map(members.map((m) => [m.characterKey, m.name]))
  const away = [...new Set(steps.map((s) => s.characterKey))].filter(
    (k) => !nameOf.has(k)
  )
  const free = members
    .map((m) => m.characterKey)
    .filter((k) => !steps.some((s) => s.characterKey === k))
  return [...permutations(free)].map((order) => {
    const left = [...order]
    const inPlaceOf = new Map(away.map((k) => [k, left.shift()]))
    const played = steps.flatMap((step) => {
      const name = nameOf.get(step.characterKey)
      if (name !== undefined) return [{ ...step, name }]
      const instead = inPlaceOf.get(step.characterKey)
      inPlaceOf.delete(step.characterKey)
      return instead ? [visits.get(instead)![0]] : []
    })
    // (a template with fewer members: the others play first)
    return looped([...left.map((k) => visits.get(k)![0]), ...played])
  })
}

/**
 * The rotations a search starts from for a team with nothing written: its main DPS's templates as
 * this team plays them, and its turns after the supports' usual visits: the templates', and each
 * lead with each combo
 */
export function startRotations(
  parts: RotationParts,
  templates: readonly RotationTemplate[] = rotationTemplates
): RotationWordStep[][] {
  const { main, visits, turns, leads, combos } = parts
  const supports = [...visits.values()].map(([usual]) => usual)
  const played = leads.flatMap((lead) =>
    combos.map((combo) => ({
      ...combo,
      words: [...lead.words, ...combo.words],
    }))
  )
  const starts = [
    ...templates
      .filter((t) => t.characterKey === main)
      .flatMap((t) => asTeamPlays(t, parts)),
    ...[...turns, ...played].map((turn) => looped([...supports, turn])),
  ]
  return [...new Map(starts.map((s) => [bySteps(s), s])).values()]
}

/** A repeated group this many times more or fewer (once more or less is an edit of its own) */
const REPEAT_STEPS = [-4, -3, -2, 2, 3, 4]
/** How many Skills and Bursts a visit starts with */
const leadLength = (words: readonly string[]) => {
  const at = words.findIndex((word) => !isLead(word))
  return at < 0 ? words.length : at
}

/** Where the main DPS plays its turn: its visit with the most field hits (-1: it has none) */
export const mainTurn = (
  steps: readonly RotationWordStep[],
  main: CharacterKey
) =>
  steps.reduce(
    (best, s, i) =>
      s.characterKey === main &&
      (best < 0 || fieldHits(s.words) > fieldHits(steps[best].words))
        ? i
        : best,
    -1
  )

/** What the main DPS's turn mostly plays: its commonest Normal Attack string or Charged Attack */
export function mainCombo(
  steps: readonly RotationWordStep[],
  main: CharacterKey
): string {
  const at = mainTurn(steps, main)
  const words = (at < 0 ? [] : steps[at].words).flatMap((word) => {
    const group = repeatOf(word)
    return group
      ? Array.from({ length: group.times }, () => group.motif).flat()
      : [word]
  })
  return (
    mostCommon(
      words.flatMap((word, i) =>
        /^(N\d|C)/i.test(word)
          ? [
              /^(C|D)/i.test(words[i + 1] ?? '')
                ? `${word} ${words[i + 1]}`
                : word,
            ]
          : []
      ),
      (combo) => combo
    )[0] ?? ''
  )
}

/**
 * A rotation with the main DPS's turn of another in place of its own: the whole of it, and only
 * what follows its Skill and Burst
 */
export function withTurnOf(
  steps: readonly RotationWordStep[],
  other: readonly RotationWordStep[],
  main: CharacterKey
): RotationWordStep[][] {
  const [at, from] = [mainTurn(steps, main), mainTurn(other, main)]
  if (at < 0 || from < 0) return []
  const [own, turn] = [steps[at].words, other[from].words]
  return [
    turn,
    [...own.slice(0, leadLength(own)), ...turn.slice(leadLength(turn))],
  ].map((words) => steps.map((s, i) => (i === at ? { ...s, words } : s)))
}

/**
 * The rotations a whole visit away: a support's played as another of its visits, the main DPS's
 * turn as another of its turns or with another lead or combo, a visit in two (a support's Skill
 * sooner and its Burst later, the main DPS's first Skill before the supports), two of one member's
 * as one, a repeated combo a few times more or fewer
 */
export function partMoves(
  steps: readonly RotationWordStep[],
  { main, visits, turns, leads, combos }: RotationParts
): RotationMove[] {
  const loops = !steps[steps.length - 1]?.words.length
  const movable = steps.slice(0, loops ? -1 : undefined)
  const moves: RotationMove[] = []
  const push = (sort: string, place: string, next: RotationWordStep[]) => {
    const own = loops ? looped(next) : next
    if (
      countAdjacentSameMember(own, loops) <=
      countAdjacentSameMember(steps, loops)
    )
      moves.push({ steps: own, sort, place })
  }
  const withWords = (i: number, words: string[]) =>
    movable.map((s, j) => (j === i ? { ...s, words } : s))
  const longest = mainTurn(movable, main)
  movable.forEach(({ characterKey, words }, i) => {
    const elsewhere = hasBurst(
      movable.flatMap((s, j) =>
        j !== i && s.characterKey === characterKey ? s.words : []
      )
    )
    const isTurn = i === longest
    const others =
      characterKey !== main
        ? (visits.get(characterKey) ?? [])
        : isTurn
          ? turns
          : []
    for (const other of others)
      if (
        other.words.join(' ') !== words.join(' ') &&
        !(elsewhere && hasBurst(other.words))
      )
        push(isTurn ? 'turn' : 'visit', characterKey, withWords(i, other.words))
    words.forEach((word, j) => {
      const group = repeatOf(word)
      if (!group) return
      for (const more of REPEAT_STEPS) {
        const times = group.times + more
        if (times < 2 || times > MOST_REPEATS) continue
        push(
          'repeats',
          characterKey,
          withWords(i, [
            ...words.slice(0, j),
            `${times}[${group.inner}]`,
            ...words.slice(j + 1),
          ])
        )
      }
    })
  })
  const without = (i: number) => movable.filter((_, j) => j !== i)
  if (longest >= 0) {
    const { words } = movable[longest]
    const cut = leadLength(words)
    const usesBurst = hasBurst(
      movable.flatMap((s, i) =>
        i !== longest && s.characterKey === main ? s.words : []
      )
    )
    for (const lead of leads)
      if (!(usesBurst && hasBurst(lead.words)))
        push(
          'lead',
          main,
          withWords(longest, [...lead.words, ...words.slice(cut)])
        )
    for (const combo of combos)
      push(
        'combo',
        main,
        withWords(longest, [...words.slice(0, cut), ...combo.words])
      )
  }
  movable.forEach((step, i) => {
    const { characterKey, words } = step
    // (the main DPS's turn itself stays whole: only its first Skill or Burst is played sooner)
    const most = characterKey === main ? leadLength(words) : words.length - 1
    for (let cut = 1; cut <= Math.min(most, words.length - 1); cut++) {
      const [head, tail] = [words.slice(0, cut), words.slice(cut)]
      const sort = characterKey === main ? 'sooner' : 'split'
      if (sort === 'split' && !(head.some(isLead) && tail.some(isLead)))
        continue
      for (let at = 0; at <= movable.length; at++) {
        if (at === i || at === i + 1) continue
        const sooner = withWords(i, tail)
        sooner.splice(at, 0, { ...step, words: head })
        push(sort, characterKey, sooner)
        if (sort === 'sooner') continue
        const later = withWords(i, head)
        later.splice(at, 0, { ...step, words: tail })
        push(sort, characterKey, later)
      }
    }
    movable.forEach((other, j) => {
      if (j <= i || other.characterKey !== characterKey) return
      const joined = [...words, ...other.words]
      push(
        'join',
        characterKey,
        withWords(j, joined).filter((_, k) => k !== i)
      )
      if (characterKey !== main)
        push(
          'join',
          characterKey,
          without(j).map((s, k) => (k === i ? { ...s, words: joined } : s))
        )
    })
  })
  return moves
}
