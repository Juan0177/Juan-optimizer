import type {
  RotationMember,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationMove, RotationScore } from './rotationCandidate'
import { rotationDiagnostics } from './rotationDiagnostics'
import { withinKinds } from './rotationDiversity'
import type { RotationEditKinds } from './rotationEdits'
import { keepsPlayable, rotationEdits } from './rotationEdits'
import { burstFillers, macroEdits } from './rotationMacroEdits'
import { changesTo } from './rotationMerge'
import { mesoEdits } from './rotationMesoEdits'
import { comboMoves, partMoves } from './rotationPartMoves'
import type { ErPrice } from './rotationSearchEr'
import type { RotationParts } from './rotationStarts'
import { wordSort } from './rotationWordParts'
import { wovenEdits } from './rotationWovenEdits'

const sameWords = (a: RotationWordStep, b: RotationWordStep) =>
  a === b ||
  (a.words.length === b.words.length &&
    a.words.every((word, i) => word === b.words[i]))

/**
 * What sort of change makes `after` of `before`, and where: a visit more or less, another order,
 * or the first word added, left out or changed in one member's visit, the main DPS's apart from
 * the supports'
 */
export function moveSort(
  before: readonly RotationWordStep[],
  after: readonly RotationWordStep[],
  main: CharacterKey
): Omit<RotationMove, 'steps'> {
  const at = after.findIndex(
    (step, i) => step.characterKey !== before[i]?.characterKey
  )
  if (after.length !== before.length)
    return {
      sort: after.length > before.length ? 'visit more' : 'visit less',
      place: (after.length > before.length ? after : before)[Math.max(0, at)]
        .characterKey,
    }
  if (at >= 0) return { sort: 'order', place: after[at].characterKey }
  const changed = before.flatMap((step, i) =>
    sameWords(step, after[i]) ? [] : [i]
  )
  if (!changed.length) return { sort: 'order' }
  if (changed.length > 1) return { sort: 'visits' }
  const { characterKey, words } = before[changed[0]]
  const whose = characterKey === main ? 'main' : 'support'
  const [change, another] = changesTo(words, after[changed[0]].words)
  const last = words[change.from - 1]
  const place = `${characterKey} ${last === undefined ? '' : wordSort(last)}`
  if (another) return { sort: `${whose} words`, place }
  const [gone] = words.slice(change.from, change.to)
  const [put] = change.as
  return {
    place,
    sort:
      gone === undefined
        ? `${whose} +${wordSort(put)}`
        : put === undefined
          ? `${whose} -${wordSort(gone)}`
          : `${whose} ${wordSort(/\//.test(put) ? put : gone)}`,
  }
}

/** What a search may change of its rotations, and what it changes them with */
export interface MoveSettings {
  members: readonly RotationMember[]
  parts: RotationParts
  /** The words each member may get (`rotationVocabulary`) */
  vocabulary: Partial<Record<CharacterKey, string[]>>
  constellations?: Partial<Record<CharacterKey, number>>
  kinds: RotationEditKinds
  /** Members whose Burst cadence is set by hand */
  fixedCadence: readonly CharacterKey[]
  /** The team has a plunger's buff (`teamPlunges`) */
  plunges: boolean
  funded?: Partial<Record<CharacterKey, number>>
  prices?: Partial<Record<CharacterKey, ErPrice>>
  /** What unmet Energy needs cost a rotation, by member (`RotationWorth.short`) */
  short?: (score: RotationScore) => Partial<Record<CharacterKey, number>>
}

/**
 * Every rotation one change away from a played one: a word or a step changed (`rotationEdits`),
 * what its play suggests (`macroEdits`), the main DPS's compound changes (`mesoEdits`), what is
 * changed inside a repeated combo (`wovenEdits`), a whole visit played another way (`partMoves`) and
 * the main DPS's combo as another (`comboMoves`)
 */
export function rotationMoves(
  steps: readonly RotationWordStep[],
  score: RotationScore,
  {
    members,
    parts,
    vocabulary,
    constellations,
    kinds,
    fixedCadence,
    plunges,
    funded,
    prices,
    short,
  }: MoveSettings
): RotationMove[] {
  const { main } = parts
  const diagnosed = rotationDiagnostics(score, { funded, prices })
  const larger = [
    ...(diagnosed
      ? macroEdits(
          steps,
          { ...diagnosed, carry: main },
          kinds,
          fixedCadence,
          burstFillers(vocabulary[main] ?? [])
        )
      : []),
    ...mesoEdits(steps, { carry: main, members, vocabulary, kinds, plunges }),
  ]
  const everything = Object.values(kinds).every(Boolean)
  const missing = Object.entries(short?.(score) ?? {})
  const moves: RotationMove[] = [
    ...rotationEdits(steps, vocabulary, kinds).map((next) => ({
      steps: next,
      ...moveSort(steps, next, main),
    })),
    ...larger
      .filter((next) => keepsPlayable(steps, next))
      .map((next) => ({ steps: next, ...moveSort(steps, next, main) })),
    ...wovenEdits(steps, { main, vocabulary, kinds, constellations }),
    ...[...partMoves(steps, parts), ...comboMoves(steps, parts)].filter(
      (move) =>
        keepsPlayable(steps, move.steps) &&
        (everything || withinKinds(steps, move.steps, kinds))
    ),
  ]
  if (missing.length)
    for (const move of moves)
      move.short = missing.find(([key]) =>
        move.place?.split(' ').includes(key)
      )?.[1]
  return moves
}
