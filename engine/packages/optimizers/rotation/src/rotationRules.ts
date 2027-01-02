import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BurstPaces } from './burstPaces'
import { keepsPaces, withPaces } from './burstPaces'
import type { RotationScore } from './rotationCandidate'
import { loopSeconds } from './rotationCandidate'
import type { ClimbRules, ClimbStart } from './rotationClimbRules'
import { shapeOf, withinKinds } from './rotationDiversity'
import type { RotationEditKinds } from './rotationEdits'
import {
  allRotationEdits,
  fieldHits,
  isBurstWord,
  isOptionalBurst,
  memberHits,
  memberWords,
  rotationGuard,
  rotationVocabulary,
  teamPlunges,
  visitHits,
} from './rotationEdits'
import { CLIMB } from './rotationGains'
import { attacksWaiting } from './rotationKit'
import { beginsLike, inOtherVisits, setupOf } from './rotationLoop'
import { rotationMoves } from './rotationMoves'
import type { ErPrice } from './rotationSearchEr'
import { rotationParts, startRotations } from './rotationStarts'
import { isCancel } from './rotationWordParts'
import type { RotationWorth } from './rotationWorth'
import { rotationWorth } from './rotationWorth'

/** A rotation written before the search, as its builds play it */
export interface WrittenRotation {
  text: string
  score: RotationScore
  /** What its plays at other swap times warn of too */
  warnings?: readonly string[]
}

/** What a rotation search works with: plain data, so a worker gets it as it is */
export interface RotationSearchJob {
  members: RotationMember[]
  /** Who plays on the field */
  main: CharacterKey
  /** The rotations it starts from… */
  starts: string[]
  /** …and those the team's kits and templates give (`startRotations`) */
  fromKits?: boolean
  /** A played rotation, the one its builds were found for: what others are worth is against it */
  base: RotationScore
  /**
   * The rotation written, if any: what it does that a search would not (a support's long turn on
   * the field, a warning, an Energy need its builds don't meet) others may do too
   */
  written?: WrittenRotation
  /** Only the written rotation is changed, only so, and its plan is kept (`rotationGuard`) */
  only?: RotationEditKinds
  /** The longest a rotation may be (s), unless only the written one is changed; none: any length */
  longest?: number
  /** How often members use their Bursts in all it plays, unless only the written one is changed */
  bursts?: BurstPaces
  /** What Energy Recharge costs the builds, and what they have (%) */
  prices?: Partial<Record<CharacterKey, ErPrice>>
  funded?: Partial<Record<CharacterKey, number>>
  /** Rotations are worth something else than their DPS (`RotationScore.objective`) */
  objective?: boolean
  /** Members whose Burst cadence is set by hand */
  fixedCadence?: readonly CharacterKey[]
  weapons?: Partial<Record<CharacterKey, string>>
  constellations?: Partial<Record<CharacterKey, number>>
}

/** The main DPS is on the field at least this share of the time, and longer than anyone else… */
const MAIN_FIELD = 0.4
/** …or at least this share of what it has in the rotation written… */
const WRITTEN_FIELD = 0.8
/** …and where only that one is changed, at least this share of its field time or damage there */
const ROLE_FIELD = 0.45
const ROLE_DAMAGE = 0.6
/** Field hits a support may have: this many, or this many more than its usual visits have */
const SUPPORT_HITS = 4
const MORE_HITS = 2
/** How many of a support's visits, the usual ones first, count for that */
const USUAL = 3
/** An attack or jump starting this much later than written waits for its member's Skill to end, seconds */
const OUTWAITED = 0.5

/**
 * Whether an attack or jump in a play only starts once its member's Skill is over (`attacksWaiting`): that
 * time is written as a wait instead, as a player would
 */
const outwaits = ({ waits = [] }: RotationScore) =>
  waits.some(({ label, seconds }) => {
    const [member, action = ''] = label.split(' ')
    return (
      seconds >= OUTWAITED &&
      attacksWaiting(member as CharacterKey) &&
      (isCancel(action) || fieldHits([action]) > 0)
    )
  })

const shares = (score: RotationScore | undefined) => {
  const field = score?.profile?.field ?? {}
  const total = Object.values(field).reduce((n, s) => n + (s ?? 0), 0)
  return Object.fromEntries(
    Object.entries(field).map(([k, s]) => [k, total > 0 ? (s ?? 0) / total : 0])
  ) as Partial<Record<CharacterKey, number>>
}

/**
 * Whether the main DPS plays its role in a rotation: a support does not take the field over.
 * Unprofiled plays keep it.
 */
function roleRule({
  main,
  written,
  only,
}: Pick<RotationSearchJob, 'main' | 'written' | 'only'>) {
  const was = written?.score.profile
  if (only && was)
    return ({ profile: now }: RotationScore) =>
      !now ||
      (now.field[main] ?? 0) >= ROLE_FIELD * (was.field[main] ?? 0) ||
      (now.damage[main] ?? 0) >= ROLE_DAMAGE * (was.damage[main] ?? 0)
  const own = shares(written?.score)
  const least = Math.min(
    MAIN_FIELD,
    WRITTEN_FIELD * (own[main] ?? Number.POSITIVE_INFINITY)
  )
  return (score: RotationScore) => {
    if (!score.profile) return true
    const now = shares(score)
    const mine = now[main] ?? 0
    return (
      mine >= least &&
      (Object.entries(now) as [CharacterKey, number][]).every(
        ([k, share]) => share <= Math.max(mine, own[k] ?? 0)
      )
    )
  }
}

/**
 * Whether a search keeps a play, however long it is: it warns of nothing that the rotation written
 * does not, and is one as a player would write it. `check`: the main DPS's role is known already
 */
export function keepRule(
  job: Pick<RotationSearchJob, 'main' | 'written' | 'only'>
) {
  const { score: own, warnings = [] } = job.written ?? {}
  const known = new Set([...(own?.warnings ?? []), ...warnings])
  const keepsRole = roleRule(job)
  const mayOutwait = !!own && outwaits(own)
  return (score: RotationScore, check?: boolean) =>
    score.warnings.every((w) => known.has(w)) &&
    (check || keepsRole(score)) &&
    (mayOutwait || !outwaits(score))
}

/**
 * Whether a member uses its Burst several times in a rotation, one of them only when ready ("Q?"):
 * those count as every other one, but all are played, so one of two costs no Energy
 */
const hasFreeBurst = (
  steps: readonly RotationWordStep[],
  characterKey: CharacterKey
) => {
  const bursts = memberWords(steps, characterKey).filter(isBurstWord)
  return bursts.length > 1 && bursts.some(isOptionalBurst)
}

/** What a search may write: everyone plays, the main DPS on the field, supports only briefly */
function writeRule(
  { members, main, only, bursts = {} }: RotationSearchJob,
  parts: ReturnType<typeof rotationParts>,
  written: readonly RotationWordStep[] | undefined
) {
  if (only && written) {
    const keepsPlan = rotationGuard(written, { cadence: only.cadence })
    return (steps: readonly RotationWordStep[]) =>
      keepsPlan(steps) && withinKinds(written, steps, only)
  }
  const plays = (steps: readonly RotationWordStep[], key: CharacterKey) =>
    steps.some((s) => s.characterKey === key && s.words.length)
  const needed = members
    .map((m) => m.characterKey)
    .filter((key) => !written || plays(written, key))
  const most = new Map(
    [...parts.visits].map(([key, visits]) => [
      key,
      Math.max(
        SUPPORT_HITS,
        MORE_HITS +
          Math.max(
            ...visits.slice(0, USUAL).map(visitHits),
            written ? memberHits(written, key) : 0
          )
      ),
    ])
  )
  const burstsOnce = members
    .map((m) => m.characterKey)
    .filter((key) => !written || !hasFreeBurst(written, key))
  return (steps: readonly RotationWordStep[]) =>
    needed.every((key) => plays(steps, key)) &&
    memberHits(steps, main) > 0 &&
    !burstsOnce.some((key) => hasFreeBurst(steps, key)) &&
    keepsPaces(steps, bursts) &&
    [...most].every(([key, hits]) => memberHits(steps, key) <= hits)
}

/**
 * How a search's climb judges and changes rotations, what they are worth, and the rotations it
 * starts from
 */
export function searchRules(job: RotationSearchJob): {
  rules: ClimbRules
  worth: RotationWorth
  starts: ClimbStart[]
} {
  const { members, main, base, written, only, prices, funded, bursts } = job
  const parts = rotationParts(members, main, job.constellations)
  const writtenSteps = written && rotationWords(written.text, members)
  const given = job.starts.map((text) => rotationWords(text, members))
  // (a player knows who comes first, and whose Burst is there every time)
  const setup = writtenSteps && setupOf(writtenSteps, main)
  const begun = writtenSteps
    ? beginsLike(writtenSteps, main)
    : (steps: RotationWordStep[]) => steps
  const starts: ClimbStart[] = [
    ...(only && writtenSteps
      ? // (a start is a change too: only one within what the search may change)
        given.filter((steps) => withinKinds(writtenSteps, steps, only))
      : given
    ).map((steps) => [steps]),
    ...(job.fromKits ? startRotations(parts, undefined, setup) : []),
  ].map((ways) =>
    ways
      .map((steps) => begun([...steps]))
      .map((steps) => (bursts && !only ? withPaces(steps, bursts) : steps))
  )
  const from = writtenSteps ?? starts[0]?.[0] ?? []
  const worth = rotationWorth(base, {
    prices,
    funded,
    needs: written?.score.er,
  })
  const keeps = keepRule(job)
  const longest = (only ? undefined : job.longest) ?? Number.POSITIVE_INFINITY
  const settings = {
    members,
    parts,
    vocabulary: rotationVocabulary(from, job.constellations, {
      weapons: job.weapons,
      fieldShare: only
        ? shares(written?.score)
        : { ...shares(written?.score), [main]: 1 },
    }),
    constellations: job.constellations,
    kinds: only ?? allRotationEdits,
    fixedCadence: job.fixedCadence ?? [],
    plunges: teamPlunges(from),
    funded,
    prices,
    short: worth.short,
  }
  return {
    worth,
    starts,
    rules: {
      members,
      main,
      allowed: writeRule(job, parts, writtenSteps),
      moves: (steps, score) =>
        rotationMoves(steps, score, settings).map((move) => ({
          ...move,
          steps: begun(move.steps),
        })),
      value: (score, steps, check) =>
        keeps(score, check) && (check || loopSeconds(score) <= longest)
          ? worth.of(score, steps)
          : undefined,
      short: (score) =>
        Object.values(worth.short(score)).reduce((sum, s) => sum + s, 0),
      shapes: {
        of: (steps) => shapeOf(steps, main),
        // (one with a single visit is played twice in a row there)
        others: (steps, score) =>
          score && shapeOf(steps, main) < 2 && 2 * loopSeconds(score) > longest
            ? []
            : inOtherVisits(steps, main).map(begun),
      },
      exhaustive: true,
      // (a rotation a little worse than the one it comes from may still lead further)
      ...(!job.objective && {
        least: (value: number) => worth.least(value * (1 - CLIMB.reach)),
      }),
    },
  }
}
