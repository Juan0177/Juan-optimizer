import type { RotationWordStep } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { RotationDiagnostics } from './rotationDiagnostics'
import type { RotationEditKinds } from './rotationEdits'
import {
  countAdjacentSameMember,
  isBurstWord,
  isOptionalBurst,
  memberWords,
} from './rotationEdits'
import { rewriteBurstWord } from './rotationScenarios'
import { wordActions } from './rotationWordParts'

/**
 * A word of the member's that is one Skill, not a recall of a summon nor one with a fallback
 * ("E", "hE?"; not Fischl's "E[recast]", "E?/Q")
 */
const isSkillWord = (word: string, characterKey: CharacterKey) => {
  const actions = wordActions([word], characterKey)
  return (
    actions.length === 1 &&
    actions[0].kind === 'skill' &&
    !actions[0].recast &&
    !actions[0].otherwise?.length
  )
}

/** What the main DPS may play in place of a Burst it has no Energy for, of the words it may get */
export const burstFillers = (words: readonly string[]) => [
  ...words.filter((w) => /^N[1-6]$/i.test(w)),
  ...(words.includes('CA') ? [1, 2, 3].map((n) => `[N${n} CA]`) : []),
]

/** A word that is one plain Burst, its settings kept ("Q", "Q[movement=4]") */
export const plainBurst = (word: string, characterKey: CharacterKey) => {
  const actions = wordActions([word], characterKey)
  return (
    actions.length === 1 &&
    actions[0].kind === 'burst' &&
    !actions[0].optional &&
    !actions[0].otherwise
  )
}

/** Diagnosed members a search tries moves for, at most */
const DIAGNOSED = 2

/** Short waits after a member's Skill so it is still on the field when its particles arrive */
const SELF_CATCH_WAITS = ['W0.3', 'W0.5']

/**
 * A rotation's steps whose loop back (a last step with no words) goes to whoever plays first, as
 * every edit's does; undefined when it brings two steps of one member together where there were none
 */
function tidy(
  steps: readonly RotationWordStep[],
  next: RotationWordStep[],
  loops: boolean
): RotationWordStep[] | undefined {
  const tidied = loops
    ? [
        ...next.slice(0, -1),
        {
          characterKey: next[0].characterKey,
          name: next[0].name,
          words: [],
        },
      ]
    : next
  if (tidied.length < (loops ? 2 : 1)) return undefined
  return countAdjacentSameMember(tidied, loops) >
    countAdjacentSameMember(steps, loops)
    ? undefined
    : tidied
}

/**
 * Each member's Burst cadence another way: "Q" used only when ready ("Q?", as often as the
 * rotation plays it), left out (a step that was only it with it), "Q?" every rotation, and
 * for the carry "Q?" with each of its `fillers` in the rotations without it. Members whose cadence
 * is set by hand (`fixed`) are left as they are: the tab plays theirs whatever is written.
 */
export function cadenceMoves(
  steps: readonly RotationWordStep[],
  carry: CharacterKey | undefined,
  fixed: readonly CharacterKey[] = [],
  fillers: readonly string[] = burstFillers(
    carry ? memberWords(steps, carry) : []
  )
): RotationWordStep[][] {
  const loops = !steps[steps.length - 1]?.words.length
  const out: RotationWordStep[][] = []
  const push = (next: RotationWordStep[]) => {
    const tidied = tidy(steps, next, loops)
    if (tidied) out.push(tidied)
  }
  steps.forEach((step, i) => {
    if (fixed.includes(step.characterKey)) return
    step.words.forEach((word, j) => {
      if (!isBurstWord(word)) return
      const withWords = (words: string[]) =>
        steps.flatMap((s, k) =>
          k !== i ? [s] : words.length ? [{ ...s, words }] : []
        )
      const replaced = (as: string[]) => [
        ...step.words.slice(0, j),
        ...as,
        ...step.words.slice(j + 1),
      ]
      // (every rotation, left out for its own fallback; or, a plain one, used when ready)
      const always = rewriteBurstWord(word, step.characterKey, { cadence: 1 })
      const without = rewriteBurstWord(word, step.characterKey, {
        cadence: 0,
        own: true,
      })
      const [burst] = always
      const isPlain =
        always.length === 1 && plainBurst(burst, step.characterKey)
      if (isOptionalBurst(word)) push(withWords(replaced(always)))
      else if (isPlain) push(withWords(replaced([`${burst}?`])))
      push(withWords(replaced(without)))
      if (step.characterKey === carry && isPlain)
        for (const filler of fillers)
          if (word !== `${burst}?/${filler}`)
            push(withWords(replaced([`${burst}?/${filler}`])))
    })
  })
  return out
}

/**
 * Particles funneled to the members whose Energy Recharge costs the most (`bottlenecks`): a
 * member whose particles go elsewhere played right before them, or back on the field for its
 * Skill right before them; and a short wait after their own Skill when its particles land with
 * another member on the field
 */
export function funnelMoves(
  steps: readonly RotationWordStep[],
  bottlenecks: RotationDiagnostics['bottlenecks'],
  kinds: Pick<RotationEditKinds, 'order' | 'visits' | 'actions'>
): RotationWordStep[][] {
  const loops = !steps[steps.length - 1]?.words.length
  const movable = loops ? steps.length - 1 : steps.length
  const out: RotationWordStep[][] = []
  const push = (next: RotationWordStep[]) => {
    const tidied = tidy(steps, next, loops)
    if (tidied) out.push(tidied)
  }
  for (const { characterKey, batteries, missesOwn } of bottlenecks.slice(
    0,
    DIAGNOSED
  )) {
    const to = steps.findIndex(
      (s, i) => i < movable && s.characterKey === characterKey && s.words.length
    )
    if (to < 0) continue
    const skill = steps[to].words.findIndex((w) => isSkillWord(w, characterKey))
    if (kinds.actions && missesOwn && skill >= 0)
      for (const wait of SELF_CATCH_WAITS) {
        const words = [...steps[to].words]
        words.splice(skill + 1, 0, wait)
        push(steps.map((s, i) => (i === to ? { ...s, words } : s)))
      }
    for (const battery of batteries.slice(0, DIAGNOSED)) {
      const from = steps.findIndex(
        (s, i) => i < movable && s.characterKey === battery && s.words.length
      )
      if (from < 0) continue
      if (kinds.order && from !== to - 1) {
        const moved = steps.filter((_, i) => i !== from)
        moved.splice(from < to ? to - 1 : to, 0, steps[from])
        push(moved)
      }
      const skill = steps[from].words.find((w) => isSkillWord(w, battery))
      if (kinds.visits && skill)
        push([
          ...steps.slice(0, to),
          { characterKey: battery, name: steps[from].name, words: [skill] },
          ...steps.slice(to),
        ])
    }
  }
  return out
}

/**
 * The steps in the order of their members' longest buffs, longest first and the carry last
 * (`buffOrder`): a buff that lasts longer can start sooner and still cover the carry, which no
 * one change reaches in a rotation of many steps
 */
export function buffOrderMove(
  steps: readonly RotationWordStep[],
  buffOrder: readonly CharacterKey[]
): RotationWordStep[] | undefined {
  const loops = !steps[steps.length - 1]?.words.length
  const movable = steps.slice(0, loops ? -1 : undefined)
  const rank = (s: RotationWordStep) => {
    const at = buffOrder.indexOf(s.characterKey)
    return at < 0 ? buffOrder.length : at
  }
  const sorted = [...movable].sort((a, b) => rank(a) - rank(b))
  if (sorted.every((s, i) => s === movable[i])) return undefined
  return tidy(steps, [...sorted, ...steps.slice(movable.length)], loops)
}

/**
 * A Skill a rotation waits for (`stalls`) used only when ready ("E?"), or in turn with its member's
 * Burst where that `mayTakeTurns` ("E?/Q": Fischl's Oz comes of either)
 */
export function stallMoves(
  steps: readonly RotationWordStep[],
  stalls: RotationDiagnostics['stalls'],
  mayTakeTurns = false
): RotationWordStep[][] {
  const loops = !steps[steps.length - 1]?.words.length
  const out: RotationWordStep[][] = []
  for (const { characterKey, action } of stalls.slice(0, DIAGNOSED)) {
    // (one already used only when ready, "E?" or "E!", is not waited for)
    if (
      !action ||
      !isSkillWord(action, characterKey) ||
      wordActions([action], characterKey)[0].optional
    )
      continue
    const isBurst = (word: string) => plainBurst(word, characterKey)
    const burst = memberWords(steps, characterKey).find(isBurst) ?? 'Q'
    steps.forEach((step, i) => {
      if (step.characterKey !== characterKey) return
      const j = step.words.indexOf(action)
      if (j < 0) return
      const withSkill = (as: string) =>
        steps.map((s, k) =>
          k === i
            ? { ...s, words: s.words.map((w, l) => (l === j ? as : w)) }
            : s
        )
      out.push(withSkill(`${action}?`))
      if (!mayTakeTurns) return
      const inTurn = withSkill(`${action}?/${burst}`).flatMap((s) => {
        if (s.characterKey !== characterKey || !s.words.length) return [s]
        const words = s.words.filter((w) => !isBurst(w))
        return words.length ? [{ ...s, words }] : []
      })
      const tidied = tidy(steps, inTurn, loops)
      if (tidied) out.push(tidied)
    })
  }
  return out
}

/**
 * The moves a search tries for a rotation from what holds it back (`rotationDiagnostics`), of the
 * kinds it may change: its Burst cadences (the costliest Bursts' first), particles funneled to
 * the costliest Energy Recharge needs, the steps in buff order, and waited-for Skills used when
 * ready
 */
export function macroEdits(
  steps: readonly RotationWordStep[],
  diagnostics: RotationDiagnostics,
  kinds: RotationEditKinds,
  fixedCadence: readonly CharacterKey[] = [],
  /** What the carry may play in place of its Burst (`burstFillers`) */
  fillers?: readonly string[]
): RotationWordStep[][] {
  const out: RotationWordStep[][] = []
  if (kinds.cadence) {
    const costly = diagnostics.costlyBursts.map((b) => b.characterKey)
    const moves = cadenceMoves(steps, diagnostics.carry, fixedCadence, fillers)
    const touchesCostly = (move: readonly RotationWordStep[]) =>
      steps.some(
        (step, i) =>
          costly.includes(step.characterKey) &&
          step.words.join(' ') !== move[i]?.words.join(' ')
      )
    out.push(
      ...moves.filter(touchesCostly),
      ...moves.filter((m) => !touchesCostly(m))
    )
  }
  out.push(...funnelMoves(steps, diagnostics.bottlenecks, kinds))
  if (kinds.order) {
    const ordered = buffOrderMove(steps, diagnostics.buffOrder)
    if (ordered) out.push(ordered)
  }
  if (kinds.actions)
    out.push(...stallMoves(steps, diagnostics.stalls, kinds.cadence))
  return out
}
