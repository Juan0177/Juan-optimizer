import {
  allArtifactSetKeys,
  type CharacterKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { isSacrificialWeapon, SACRIFICIAL_WEAPONS } from './sacrificial'
import type { SimBuffOwner, SimGear } from './types'

export type TeamGear = Partial<Record<CharacterKey, SimGear>>

/**
 * What a play asked of the gear each member wears, with the answers: whether it holds a weapon
 * (`<weapon>`), wears so many pieces of a set (`<set>#<pieces>`), the refinement a weapon was
 * played at (`<weapon>@`) and whether an item's extra hits were real ones (`<item>!`)
 */
export type GearAnswers = Partial<
  Record<CharacterKey, Record<string, boolean | number>>
>

const SETS: ReadonlySet<string> = new Set(allArtifactSetKeys)

/** The questions of one kind, by item: every hit asks some, and there are a few hundred */
const questionsOf = (ending: string) => {
  const made = new Map<string, string>()
  return (item: string) => {
    let question = made.get(item)
    if (!question) made.set(item, (question = `${item}${ending}`))
    return question
  }
}
const fourOf = questionsOf('#4')
const hitsOf = questionsOf('!')
const refinementsOf = questionsOf('@')

const refinementOf = (gear: SimGear | undefined) =>
  Math.min(5, Math.max(1, gear?.refinement ?? 1))

interface Asked {
  item: string
  /** So many pieces of a set (undefined: a weapon) */
  pieces: number | undefined
  isRefinement: boolean
}
const asked = new Map<string, Asked>()
/** A question taken apart, once: a run asks the same few hundred of every candidate's gear */
function askedIn(question: string): Asked {
  let parts = asked.get(question)
  if (!parts) {
    const [item, pieces] = question.replace(/[@!]$/, '').split('#')
    parts = {
      item,
      pieces: pieces === undefined ? undefined : Number(pieces),
      isRefinement: question.endsWith('@'),
    }
    asked.set(question, parts)
  }
  return parts
}

/** undefined: this gear has nothing to do with it (the refinement of a weapon it doesn't have) */
function answerOf(
  gear: SimGear | undefined,
  question: string
): boolean | number | undefined {
  const { item, pieces, isRefinement } = askedIn(question)
  if (isRefinement)
    return gear?.weapon === item ? refinementOf(gear) : undefined
  return pieces === undefined
    ? gear?.weapon === item
    : (gear?.sets?.[item] ?? 0) >= pieces
}

/** The set whose wearer's own reactions on the field cut its Skill's cooldown */
export const CUTTING_SET = 'ThunderingFury'

/**
 * How much another answer to it can change a play: whole Skills ('skills'), a few percent of the
 * damage ('some': attack speed, heals), or nothing (a real extra hit can set off a kit as any hit
 * does, but its damage is counted either way: `SimHit.tried`)
 */
export function playChange(question: string): 'skills' | 'some' | undefined {
  if (question.endsWith('!')) return undefined
  const [item] = question.split(/[#@]/)
  return item === CUTTING_SET || isSacrificialWeapon(item) ? 'skills' : 'some'
}

/** What this gear answers otherwise than a play was answered: `[member, question, answer]` each */
export const otherAnswers = (answers: GearAnswers, gear: TeamGear) =>
  Object.entries(answers).flatMap(([member, own]) =>
    Object.entries(own ?? {}).flatMap(([question, answer]) => {
      const other = answerOf(gear[member as CharacterKey], question)
      return other === undefined || other === answer
        ? []
        : [[member as CharacterKey, question, other] as const]
    })
  )

/** Whether a play that got these answers is the play of this gear too (its candidates the same) */
export function playsAs(answers: GearAnswers, gear: TeamGear) {
  for (const member in answers) {
    const own = answers[member as CharacterKey]
    const worn = gear[member as CharacterKey]
    for (const question in own) {
      const other = answerOf(worn, question)
      if (other !== undefined && other !== own[question]) return false
    }
  }
  return true
}

/**
 * A team's gear as a play asks about it. Most weapons and sets only open their own buff windows,
 * which a play has for every candidate (`SimGear.candidates`) whoever wears it: what it did ask of
 * the gear worn (`answers`) is all it takes from it. It asks as late as it can, only where the
 * answer changes something, so that few candidates need a play of their own.
 */
export class WornGear {
  readonly answers: GearAnswers = {}
  private readonly candidates = new Map<CharacterKey, Set<string>>()

  static of(gear: TeamGear | WornGear) {
    return gear instanceof WornGear ? gear : new WornGear(gear)
  }

  private constructor(private readonly gear: TeamGear) {
    for (const [member, own] of Object.entries(gear))
      this.candidates.set(
        member as CharacterKey,
        new Set([
          ...(own?.candidates?.weapons ?? []),
          ...(own?.candidates?.sets ?? []),
        ])
      )
  }

  private record(
    member: CharacterKey,
    question: string,
    answer: () => boolean | number
  ) {
    let own = this.answers[member]
    if (!own) this.answers[member] = own = {}
    return (own[question] ??= answer())
  }
  private ask(member: CharacterKey, question: string) {
    return (
      this.answers[member]?.[question] ??
      this.record(
        member,
        question,
        () => answerOf(this.gear[member], question) === true
      )
    )
  }

  /** Holds the weapon: for what changes the play (cooldowns, attack speed, heals) */
  wears(member: CharacterKey, weapon: string) {
    return this.ask(member, weapon) === true
  }
  wearsSet(member: CharacterKey, set: string, pieces = 4) {
    const question = pieces === 4 ? fourOf(set) : `${set}#${pieces}`
    return this.ask(member, question) === true
  }
  /**
   * `wears` (`<set>#<pieces>`: `wearsSet`) not noted: for an effect that is followed both ways and
   * asked about only once they differ
   */
  peek(member: CharacterKey, item: string) {
    return answerOf(this.gear[member], item) === true
  }
  /** The play goes by whether the member has the item `peek`ed at */
  note(member: CharacterKey, item: string) {
    this.ask(member, item)
  }
  /**
   * An item's extra hit: a real one for who has it, else one for its builds only (`tried`), or
   * none (undefined: a candidate's extra hits are not asked for)
   */
  strike<T extends object>(member: CharacterKey, item: string, hit: T) {
    if (this.strikes(member, item)) return hit
    return this.gear[member]?.candidates?.hits
      ? { ...hit, tried: true as const }
      : undefined
  }
  strikes(member: CharacterKey, item: string) {
    return this.ask(member, hitsOf(item)) === true
  }
  /** The refinement the weapon is played at: the one held, or the candidate's */
  refinement(member: CharacterKey, weapon: string) {
    const own = this.gear[member]
    return this.record(member, refinementsOf(weapon), () =>
      own?.weapon === weapon
        ? refinementOf(own)
        : (own?.candidates?.refinements?.[weapon] ?? refinementOf(own))
    ) as number
  }
  /** Holds it, or it is one of the member's candidates: for its own buff windows only */
  holds(member: CharacterKey, weapon: string) {
    return this.isCandidate(member, weapon) || this.wears(member, weapon)
  }
  /** `holds`, of a set's 4 pieces */
  opens(member: CharacterKey, set: string) {
    return this.isCandidate(member, set) || this.wearsSet(member, set)
  }
  private isCandidate(member: CharacterKey, item: string) {
    return !!this.candidates.get(member)?.has(item)
  }
  /**
   * Whether an attack speed bonus counts, asked as an attack reads it: a weapon's or set's is
   * there for every candidate, and counts for who really has it
   */
  quickens(owner: SimBuffOwner, source: string) {
    if (owner === 'team') return true
    if (SETS.has(source)) return this.wearsSet(owner, source)
    return !getWeaponStat(source as WeaponKey) || this.wears(owner, source)
  }
  /** Its Sacrificial weapon's refinement; none held: undefined (a play says so: `noticeResets`) */
  sacrificial(member: CharacterKey) {
    const own = this.gear[member]
    return isSacrificialWeapon(own?.weapon) ? refinementOf(own) : undefined
  }
  /** The play goes by whether a Sacrificial weapon reset the member's Skill */
  noticeResets(member: CharacterKey) {
    for (const weapon of SACRIFICIAL_WEAPONS)
      if (this.wears(member, weapon)) this.refinement(member, weapon)
  }
}
