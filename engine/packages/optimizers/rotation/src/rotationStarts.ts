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
import { rewriteBurstWord } from './burstRewrite'
import {
  hasBurst,
  isBurstWord,
  melee,
  memberWords,
  teamPlunges,
  visitHits,
} from './rotationEdits'
import type { KitPlayer } from './rotationKit'
import {
  attacksWaiting,
  holdsSkill,
  normalStringLength,
  plungesOf,
  skillPlunges,
  skillTurns,
  TURN_SECONDS,
  wholeSkills,
} from './rotationKit'
import { plainBurst } from './rotationMacroEdits'
import { repeatOf, roughSeconds, visitText } from './rotationWordParts'
import { wrapped } from './rotationWriting'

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
  /**
   * The main DPS's turns as its templates write them, of plunges in a team for those, and of a held
   * Skill whenever it is ready
   */
  turns: readonly RotationWordStep[]
  /** Its turns with its Skill whenever that is ready again, each ended in several ways */
  skilled: readonly (readonly RotationWordStep[])[]
  /** What else its turn may start with, the usual one first… */
  leads: readonly RotationWordStep[]
  /** …and go on with: its kit's combos, each for about as long… */
  combos: readonly RotationWordStep[]
  /** …or, after its Skill, with a wait: a Skill that attacks by itself (`attacksWaiting`) */
  stays: readonly RotationWordStep[]
  /** What may take a combo's place too: one after a Charged Attack, or with plunges in it */
  mixed: readonly RotationWordStep[]
}

/** Every support's visits, whatever its templates have */
const PLAIN_VISITS = ['E Q', 'Q E', 'E', 'Q']
const HELD_VISITS = ['hE Q', 'hE']
/** What the main DPS's turn starts with, before its combo, the usual one first */
const LEADS = ['E Q', 'Q E', 'E', 'Q']
const HELD_LEAD = 'hE Q'
/** A melee main DPS's combo in a team with a plunger's buff, as Xiao's template writes it */
const jumpPlunge = (characterKey: CharacterKey) =>
  `J ${plungesOf(characterKey).at(-1)}`
/** A held Skill is tried again after each of so many hits… */
const TRIED_AFTER = [1, 2]
/** …about this much of the time ready: a team may fill it sooner than its member does alone */
const TRIES_READY = 0.4
/** A turn that waits in its Skill does for this much of the time a turn has left */
const STAYS = [1, 0.75, 0.5]
/** The most times a combo is repeated */
export const MOST_REPEATS = 20

const isSkill = (word: string) => /^[th]?E(?![a-z])/i.test(word)
/** A visit with its member's Skills played to their end ("E Q": Gaming's "E P Q") */
const whole = (characterKey: CharacterKey, visit: string) =>
  wholeSkills(characterKey, visit.split(' ')).join(' ')

const bySteps = (steps: readonly RotationWordStep[]) =>
  steps.map(visitText).join(' > ')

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
 * usual ones first, and its plunges in a team they are worth it in (`plunges`)
 */
function combos(characterKey: CharacterKey, plunges: boolean): string[] {
  const length = normalStringLength(characterKey)
  const kit = kitModels[characterKey]
  const strings = (...hits: number[]) => hits.filter((n) => n <= length)
  return [
    ...new Set([
      `N${length} D`,
      ...(plunges ? [jumpPlunge(characterKey)] : []),
      `N${Math.min(3, length)} CA`,
      'N1 CA',
      ...(!kit || chargeFollows(kit) === 'nothing' ? ['CA'] : []),
      ...strings(1, 2, 3, 4).flatMap((n) => [`N${n} CA`, `N${n} CA D`]),
      ...strings(2, 3, 4, 5, 6).map((n) => `N${n} D`),
      `N${length}`,
    ]),
  ]
}

/**
 * Combos with an attack of another kind (`repeated`: a combo for as long as a turn has left): one
 * Charged Attack before strings alone, as some kits need it once a turn, and a plunge after each
 * where plunges are worth it
 */
function mixedCombos(
  characterKey: CharacterKey,
  plunges: boolean,
  repeated: (combo: string) => string
): string[] {
  const length = normalStringLength(characterKey)
  const kit = kitModels[characterKey]
  const charge = !kit || chargeFollows(kit) === 'nothing' ? 'CA' : 'N1 CA'
  const strings = (...hits: number[]) =>
    [...new Set(hits)].filter((n) => n <= length)
  return [
    ...strings(3, 4, length).map((n) => `${charge} ${repeated(`N${n} D`)}`),
    ...(plunges ? strings(1, 2, 3) : []).map((n) =>
      repeated(`N${n} CA ${jumpPlunge(characterKey)}`)
    ),
  ]
}

/** What a team may play on the field, member by member, with `main` as its main DPS */
export function rotationParts(
  members: readonly RotationMember[],
  main: CharacterKey,
  constellations: Partial<Record<CharacterKey, number>> = {},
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
            ...PLAIN_VISITS.map((own) => whole(characterKey, own)),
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
  const plunges = teamPlunges(members) && melee(main) && !skillPlunges(main)
  const own = combos(main, plunges)
  const player: KitPlayer = {
    characterKey: main,
    constellation: constellations[main] ?? 0,
    team: members.map((m) => m.characterKey),
  }
  // (without its constellation too: one that makes its attacks longer leaves a turn fewer of them)
  const waysOf = (lead: string, combo: string, cut: boolean) =>
    [player, { ...player, constellation: 0 }].flatMap(
      (as) => skillTurns(as, lead, combo, cut) ?? []
    )
  // (its Skill after any attack of its longest string, or after whole combos)
  const usual = LEADS.map((lead) => whole(main, lead))
  const skilled = usual
    .filter((lead) => lead.split(' ').some(isSkill))
    .flatMap((lead) => [
      waysOf(lead, own[0], true),
      ...own
        .filter((combo) => !combo.endsWith(' D'))
        .map((combo) => waysOf(lead, combo, false)),
    ])
  const left = TURN_SECONDS - roughSeconds(usual[0].split(' '))
  const repeated = (combo: string) => {
    const times = Math.round(left / roughSeconds(combo.split(' ')))
    return times > 1 ? `${Math.min(MOST_REPEATS, times)}[${combo}]` : combo
  }
  const heldAgain = (lead: string, hits: number) => {
    const each =
      roughSeconds([`N${hits}`]) + TRIES_READY * roughSeconds(['hE'])
    const times = Math.min(MOST_REPEATS, Math.round(left / each))
    return visit(main, `${lead} ${times}[N${hits} hE?]`)
  }
  return {
    main,
    members,
    visits,
    turns: once([
      ...written.flatMap((s) => visit(main, s.words)),
      ...(plunges
        ? visit(main, `${usual[0]} ${repeated(jumpPlunge(main))}`)
        : []),
      ...(holdsSkill(main)
        ? usual
            .filter((lead) => lead.split(' ').some(isSkill))
            .flatMap((lead) =>
              TRIED_AFTER.flatMap((hits) => heldAgain(lead, hits))
            )
        : []),
    ]),
    skilled: skilled
      .map((ways) => once(ways.flatMap((words) => visit(main, wrapped(words)))))
      .filter((ways) => ways.length),
    leads: once(
      [...usual, ...(holdsSkill(main) ? [HELD_LEAD] : [])].flatMap((lead) =>
        visit(main, lead)
      )
    ),
    combos: once(own.flatMap((combo) => visit(main, repeated(combo)))),
    stays: attacksWaiting(main)
      ? once(
          STAYS.flatMap((share) =>
            visit(main, `W${Math.round(left * share * 10) / 10}`)
          )
        )
      : [],
    mixed: once(
      mixedCombos(main, plunges, repeated).flatMap((combo) =>
        visit(main, combo)
      )
    ),
  }
}

/** What a main DPS's turn may go on with after `lead`: its waits in the Skill first */
export const combosAfter = (
  lead: readonly string[],
  { stays, combos }: Pick<RotationParts, 'stays' | 'combos'>
): readonly RotationWordStep[] =>
  stays.length && lead.some(isSkill) ? [...stays, ...combos] : combos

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
  // (one that begins with a group has its bracket in its name: "{Sucrose E | Sucrose N1}")
  const back = name.replace(/^\{+/, '')
  return [...played, { characterKey, name: back, words: [] }]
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
              ? rewriteBurstWord(word, step.characterKey, { cadence: 0 })
              : [word]
        ),
  }))
  const played = eased.flatMap((step, i) =>
    step.words.length
      ? [step]
      : steps[i].words.length && !memberWords(eased, step.characterKey).length
        ? [{ ...step, words: wholeSkills(step.characterKey, ['E']) }]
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
 * this team plays them, and its turns after the supports' usual visits: the templates', those with
 * its Skill whenever it is ready, and each lead with each combo. One that may end in several ways
 * is one start with all of them, the usual one first. `setup`: what the supports play before those
 * turns, instead of their usual visits
 */
export function startRotations(
  parts: RotationParts,
  templates: readonly RotationTemplate[] = rotationTemplates,
  setup?: readonly RotationWordStep[]
): RotationWordStep[][][] {
  const { main, visits, turns, skilled, leads } = parts
  const supports = setup ?? [...visits.values()].map(([usual]) => usual)
  const played = leads.flatMap((lead) =>
    combosAfter(lead.words, parts).map((combo) => ({
      ...combo,
      words: [...lead.words, ...combo.words],
    }))
  )
  const starts = [
    ...templates
      .filter((t) => t.characterKey === main)
      .flatMap((t) => asTeamPlays(t, parts).map((steps) => [steps])),
    ...[
      ...turns.map((turn) => [turn]),
      ...skilled,
      ...played.map((turn) => [turn]),
    ].map((ways) => ways.map((turn) => looped([...supports, turn]))),
  ]
  return [...new Map(starts.map((ways) => [bySteps(ways[0]), ways])).values()]
}

/** Where the main DPS plays its turn: its visit with the most field hits (-1: it has none) */
export const mainTurn = (
  steps: readonly RotationWordStep[],
  main: CharacterKey
) =>
  steps.reduce(
    (best, s, i) =>
      s.characterKey === main &&
      (best < 0 || visitHits(s) > visitHits(steps[best]))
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
