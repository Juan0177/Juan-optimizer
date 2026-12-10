import type {
  RotationAction,
  RotationMember,
  RotationWordStep,
  SyntaxNode,
} from '@genshin-optimizer/engine/sim'
import {
  nodeWord,
  parseRotation,
  rotationWords,
  stepSyntax,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { burstUses } from './rotationWordParts'

/**
 * How often a member casts their Elemental Burst in a scenario:
 * 1 = every rotation, 2 = every 2nd rotation, 3 = every 3rd rotation, 0 = skip completely.
 */
export type BurstCadence = 1 | 2 | 3 | 0

/** All cadence choices offered in order. */
export const BURST_CADENCES: readonly BurstCadence[] = [1, 2, 3, 0]

/** Guardrail so a Cartesian product of choices stays snappy to run. */
export const MAX_COMPARISON_SCENARIOS = 16

/** What the written rotation tells us about one member who casts Q. */
export interface BurstMemberInfo {
  characterKey: CharacterKey
  name: string
  /** Current cadence from the ER calculator (as the rotation plays it, else 1) */
  baselineCadence: BurstCadence
  /** Initial checked cadences when the dialog opens */
  defaultCadences: BurstCadence[]
  /** Fallback action already written in the rotation (e.g. "N4" from "Q/N4"), if any */
  defaultInstead: string
  /** Whether the rotation text already had Q? or Q/alt for this member */
  optionalInText: boolean
}

/** User configuration for one bursting member inside the scenario comparator. */
export interface BurstMemberConfig {
  characterKey: CharacterKey
  cadences: BurstCadence[]
  /** Action(s) to play instead of Q when Q is skipped (e.g. "N4" or "N2 CA"). Empty = omit Q. */
  instead: string
}

/** Choice chosen for one bursting member in a concrete scenario. */
export interface ScenarioMemberChoice {
  cadence: BurstCadence
  instead?: string
}

/** Optional user-typed extra rotation variant to compare alongside cadence scenarios. */
export interface CustomScenarioInput {
  id: string
  label: string
  text: string
}

/** One concrete scenario ready to preview, optimize, and rank. */
export interface RotationScenario {
  id: string
  kind: 'cadence' | 'custom'
  label?: string
  /** Rotation text played for this scenario */
  text: string
  /** Explicit Burst cadence overrides for the ER calculator & everyNthBursts */
  burstEvery: Partial<Record<CharacterKey, number>>
  /** Per-member cadence + fallback choices (for cadence scenarios) */
  choices: Partial<Record<CharacterKey, ScenarioMemberChoice>>
  /** Matches the user's current rotation & ER cadence */
  isBaseline: boolean
}

/** A fallback as one word after "/" ("N4", "[N2 CA]": several words in brackets) */
export function compactAlternative(instead: string): string {
  const words = cleanAlternative(instead).split(' ').filter(Boolean)
  return words.length > 1 ? `[${words.join(' ')}]` : (words[0] ?? '')
}

/** Normalize fallback text for standalone insertion (e.g. when Burst is skipped completely). */
export function cleanAlternative(instead: string): string {
  return instead.trim().replace(/\s+/g, ' ')
}

/**
 * Detect every team member who casts Elemental Burst (`Q`) in the written rotation, in any form
 * the parser reads ("Q?/N3", "EQ/EN4", "E/QE", "[Q N1]?/[N2]", "E?/Q", "2[[Q N1]?/[N2]]"), in the
 * order they appear, along with their current cadence and any written fallback.
 */
export function detectBurstMembers(
  text: string,
  names: readonly RotationMember[],
  currentBurstEvery?: Partial<Record<CharacterKey, number>>
): BurstMemberInfo[] {
  const parsed = parseRotation(text, names)
  const seen = new Map<CharacterKey, BurstMemberInfo>()
  const nameByKey = new Map(names.map((n) => [n.characterKey, n.name]))
  for (const step of parsed.steps) {
    const bursts = burstUses(step.actions)
    if (!bursts.length) continue
    const optionalInText = bursts.some((b) => b.optional)
    const foundAlt = bursts.find((b) => b.alt)?.alt ?? ''
    const existing = seen.get(step.characterKey)
    if (existing) {
      if (optionalInText) existing.optionalInText = true
      if (!existing.defaultInstead && foundAlt)
        existing.defaultInstead = foundAlt
      continue
    }
    const rawCurrent = currentBurstEvery?.[step.characterKey]
    const current: BurstCadence =
      rawCurrent === 0
        ? 0
        : rawCurrent === 2 || rawCurrent === 3
          ? rawCurrent
          : rawCurrent === 1
            ? 1
            : optionalInText
              ? 2
              : 1
    seen.set(step.characterKey, {
      characterKey: step.characterKey,
      name: nameByKey.get(step.characterKey) ?? step.characterKey,
      baselineCadence: current,
      defaultCadences:
        current !== 1 ? [1, current] : optionalInText ? [1, 2] : [1],
      defaultInstead: foundAlt,
      optionalInText,
    })
  }
  return [...seen.values()]
}

/** Validate a user's "Instead of Q" action string (empty is valid = omit Q). */
export function validateInsteadAction(
  characterKey: CharacterKey,
  name: string,
  instead: string
): { valid: boolean; error?: string } {
  const cleaned = cleanAlternative(instead)
  if (!cleaned) return { valid: true }
  const parsed = parseRotation(`${name} ${cleaned}`, [{ characterKey, name }])
  if (parsed.warnings.length > 0)
    return { valid: false, error: parsed.warnings[0] }
  // (one step of the member's own: no arrow, no loop back)
  if (parsed.steps.length !== 1 || parsed.loopsTo)
    return { valid: false, error: `"${cleaned}": one step of actions, no "->"` }
  if (!parsed.steps[0].actions.length)
    return { valid: false, error: `"${cleaned}" is not a valid action` }
  return { valid: true }
}

/** An action's text without "?" or "!" ("Q?[movement=4]" → "Q[movement=4]") */
const mandatory = (text: string) => text.replace(/[?!]/g, '')

/**
 * One word (as the parser reads it) rewritten for a member's chosen Burst cadence & fallback;
 * `own`: skipped, each Burst's own written fallback in its place (an opener with no Energy)
 */
export function rewriteBurstWord(
  word: string,
  characterKey: CharacterKey,
  choice: ScenarioMemberChoice & { own?: boolean }
): string[] {
  const ownFallback = choice.own && choice.cadence === 0
  const instead = cleanAlternative(choice.instead ?? '')
  const insteadWords = instead ? instead.split(' ') : []
  /** Words as one after "/" ("N4", "[N2 CA]") */
  const oneWord = (words: string[]) =>
    words.length > 1 ? `[${words.join(' ')}]` : words[0]
  /**
   * A Burst with its written fallback (`own`, rewritten): every rotation, plain; every Nth, with the
   * fallback chosen (its own by default); skipped, the fallback chosen in its place
   */
  const burst = (text: string, own: string[] = []) => {
    if (choice.cadence === 1) return [mandatory(text)]
    if (choice.cadence === 0) return ownFallback ? own : insteadWords
    const alt = oneWord(insteadWords.length ? insteadWords : own)
    return [alt ? `${mandatory(text)}/${alt}` : mandatory(text)]
  }
  /** A repeat's or fallback's own brackets taken off: "4[CA]" is not "4[[CA]]" */
  const inner = (nodes: readonly SyntaxNode[]) => {
    const [only] = nodes
    return nodes.length === 1 && only.type === 'bracket' && !only.group
      ? only.body
      : nodes
  }
  const rewrite = (s: string, node: SyntaxNode): string[] => {
    switch (node.type) {
      case 'action':
        return node.action.kind === 'burst'
          ? burst(node.action.text)
          : [node.action.text]
      case 'note':
        return []
      case 'error':
        return [nodeWord(s, node) ?? '']
      case 'repeat': {
        const words = inner(node.body).flatMap((n) => rewrite(s, n))
        return words.length ? [`${node.count}[${words.join(' ')}]`] : []
      }
      case 'bracket':
        if (!node.group) {
          const words = node.body.flatMap((n) => rewrite(s, n))
          return words.length ? [`[${words.join(' ')}]`] : []
        }
        return group(s, node, node.otherwise)
      case 'alternative': {
        const last = node.first[node.first.length - 1]
        if (last?.type === 'bracket')
          return [
            ...node.first.slice(0, -1).flatMap((n) => rewrite(s, n)),
            ...group(
              s,
              last,
              last.ternary && last.otherwise ? last.otherwise : node.second
            ),
          ]
        if (node.noted) return [nodeWord(s, node) ?? '']
        // (one Skill, Burst or dash before "/": its fallback rewritten node by node, a group or
        // fallback in it too, "E?/[Q N1]?/[N2]", "E?/Q/N2")
        const [only] = node.first
        if (
          node.first.length === 1 &&
          only.type === 'action' &&
          ['skill', 'burst', 'dash'].includes(only.action.kind)
        ) {
          const own = node.second.flatMap((n) => rewrite(s, n))
          const lead = only.action.text
          if (only.action.kind === 'burst') return burst(lead, own)
          const alt = oneWord(own)
          return [
            alt ? `${lead}/${alt}` : /[?!]/.test(lead) ? lead : `${lead}?`,
          ]
        }
        // (the one action the alternative decides, read as the parser plays it)
        const played = stepSyntax(nodeWord(s, node) ?? '', characterKey).actions
        const at = played.findIndex((a) => a.optional && a.text.includes('/'))
        const lead =
          at >= 0
            ? played[at]
            : played.find((a) => a.optional && a.kind === 'burst')
        if (!lead) return [nodeWord(s, node) ?? '']
        const leadText = lead.text.split('/')[0]
        const others = played.filter((a) => a !== lead).map((a) => a.text)
        const before = others.slice(0, played.indexOf(lead))
        const after = others.slice(played.indexOf(lead))
        const ownWords = (a: RotationAction) =>
          (a.otherwise ?? [])
            .filter((x) => x.inGroup === undefined)
            .map((x) => x.text)
        if (lead.kind === 'burst')
          return [...before, ...burst(leadText, ownWords(lead)), ...after]
        // (a Skill or dash with a Burst in its fallback, "EN1?/EQ": the Burst rewritten there)
        const otherwise = (lead.otherwise ?? []).flatMap((a) =>
          a.inGroup !== undefined
            ? []
            : a.kind === 'burst' && a.group === undefined
              ? burst(a.text.split('/')[0], ownWords(a))
              : [a.text]
        )
        const alt = oneWord(otherwise)
        return [
          ...before,
          alt
            ? `${leadText}/${alt}`
            : /[?!]/.test(leadText)
              ? leadText
              : `${leadText}?`,
          ...after,
        ]
      }
    }
  }
  /** A group led by the Burst: every rotation, all of it; every Nth, the group with the fallback chosen (its own by default); skipped, the fallback in its place. A Skill's group: the Bursts in it and in its fallback rewritten, the group kept */
  const group = (
    s: string,
    node: Extract<SyntaxNode, { type: 'bracket' }>,
    otherwise: SyntaxNode[] | undefined
  ) => {
    const [lead, ...rest] = node.body
    if (lead?.type === 'action' && lead.action.kind === 'burst') {
      const restWords = rest.flatMap((n) => rewrite(s, n))
      const head = mandatory(lead.action.text)
      if (choice.cadence === 1) return [head, ...restWords]
      const own = inner(otherwise ?? []).flatMap((n) => rewrite(s, n))
      if (choice.cadence === 0) return ownFallback ? own : insteadWords
      return [
        groupText(
          node.ternary,
          [head, ...restWords],
          insteadWords.length ? insteadWords : own
        ),
      ]
    }
    const then = node.body.flatMap((n) => rewrite(s, n))
    const alt = inner(otherwise ?? []).flatMap((n) => rewrite(s, n))
    return then.length ? [groupText(node.ternary, then, alt)] : alt
  }
  return stepSyntax(word, characterKey).nodes.flatMap((n) => rewrite(word, n))
}

/** A group written back, in the form it was written ("[Q N1]?/[N2]" or "[Q? N1 : N2]") */
function groupText(ternary: boolean, then: string[], alt: string[]) {
  const [lead, ...rest] = then
  // (a Skill keeps its "!": "[E! Q : N2]")
  if (ternary)
    return `[${[/[?!]/.test(lead) ? lead : `${lead}?`, ...rest].join(' ')}${alt.length ? ` : ${alt.join(' ')}` : ''}]`
  return `[${then.join(' ')}]?${alt.length ? `/[${alt.join(' ')}]` : ''}`
}

/**
 * Rewrite a written rotation according to per-member Burst cadence & fallback choices:
 * - Every (1): plain `Q` (clears `?` / `/alt` so ER calc counts every rotation)
 * - Every 2nd / 3rd (2 / 3): `Q/<alt>` if a fallback is set, else plain `Q` (thinned by `everyNthBursts`)
 * - Skip (0): replaces `Q` with `<alt>` or drops `Q` (and drops any step left empty, fixing loop-back)
 */
export function rewriteBurstRotation(
  baseText: string,
  names: readonly RotationMember[],
  choices: Partial<Record<CharacterKey, ScenarioMemberChoice>>
): string {
  const steps = rotationWords(baseText, names)
  if (!steps.length) return baseText.trim()

  const last = steps[steps.length - 1]
  const hasLoop = last.words.length === 0
  const body = hasLoop ? steps.slice(0, -1) : steps

  const nextBody: RotationWordStep[] = []
  for (const step of body) {
    const choice = choices[step.characterKey]
    if (!choice) {
      nextBody.push(step)
      continue
    }
    const words = step.words.flatMap((w) =>
      rewriteBurstWord(w, step.characterKey, choice)
    )
    if (words.length > 0) nextBody.push({ ...step, words })
  }

  if (!nextBody.length) return baseText.trim()

  if (hasLoop) {
    const stillPresent = nextBody.some(
      (s) => s.characterKey === last.characterKey
    )
    nextBody.push(
      stillPresent
        ? last
        : {
            characterKey: nextBody[0].characterKey,
            name: nextBody[0].name,
            words: [],
          }
    )
  }

  return wordsRotationText(nextBody)
}

/**
 * Generate the Cartesian product of selected Burst cadences plus any custom rotation scenarios.
 * Returns total count and caps generated cadence scenarios at `MAX_COMPARISON_SCENARIOS`.
 */
export function buildRotationScenarios({
  baseText,
  names,
  configs,
  baselineBurstEvery,
  customScenarios = [],
}: {
  baseText: string
  names: readonly RotationMember[]
  configs: readonly BurstMemberConfig[]
  baselineBurstEvery?: Partial<Record<CharacterKey, number>>
  customScenarios?: readonly CustomScenarioInput[]
}): {
  scenarios: RotationScenario[]
  totalCount: number
  truncated: boolean
} {
  const activeConfigs = configs.map((c) => ({
    ...c,
    cadences: c.cadences.length ? c.cadences : ([1] as BurstCadence[]),
  }))

  const cartesianTotal = activeConfigs.reduce(
    (prod, c) => prod * c.cadences.length,
    1
  )
  const validCustoms = customScenarios.filter((c) => c.text.trim().length > 0)
  const totalCount = cartesianTotal + validCustoms.length
  const truncated = cartesianTotal > MAX_COMPARISON_SCENARIOS

  // Build combinations in deterministic order up to the cap
  let combos: Partial<Record<CharacterKey, ScenarioMemberChoice>>[] = [{}]
  for (const cfg of activeConfigs) {
    const next: Partial<Record<CharacterKey, ScenarioMemberChoice>>[] = []
    const instead = cleanAlternative(cfg.instead) || undefined
    for (const prefix of combos) {
      for (const cadence of cfg.cadences) {
        if (next.length >= MAX_COMPARISON_SCENARIOS) break
        next.push({
          ...prefix,
          [cfg.characterKey]: {
            cadence,
            ...(cadence !== 1 && instead ? { instead } : {}),
          },
        })
      }
      if (next.length >= MAX_COMPARISON_SCENARIOS) break
    }
    combos = next
  }

  const seen = new Set<string>()
  const scenarios: RotationScenario[] = []
  const currentText = wordsRotationText(rotationWords(baseText, names))

  for (const choices of combos) {
    const text = rewriteBurstRotation(baseText, names, choices)
    const burstEvery: Partial<Record<CharacterKey, number>> = {}
    for (const [ck, ch] of Object.entries(choices) as [
      CharacterKey,
      ScenarioMemberChoice,
    ][]) {
      burstEvery[ck] = ch.cadence
    }
    const sig = `${text}|${JSON.stringify(burstEvery)}`
    if (seen.has(sig)) continue
    seen.add(sig)

    const isBaseline =
      text === currentText &&
      activeConfigs.every((cfg) => {
        const ch = choices[cfg.characterKey]
        const base = baselineBurstEvery?.[cfg.characterKey] ?? 1
        return ch?.cadence === base
      })

    const id =
      activeConfigs
        .map((cfg) => {
          const ch = choices[cfg.characterKey]!
          return `${cfg.characterKey}:${ch.cadence}${ch.instead ? `:${compactAlternative(ch.instead)}` : ''}`
        })
        .join('|') || 'base'

    scenarios.push({
      id,
      kind: 'cadence',
      text,
      burstEvery,
      choices,
      isBaseline,
    })
  }

  // Keep the unmodified rotation available even when every selected variant rewrites it.
  if (!scenarios.some((scenario) => scenario.isBaseline))
    scenarios.unshift({
      id: 'current',
      kind: 'cadence',
      text: baseText,
      burstEvery: { ...baselineBurstEvery },
      choices: {},
      isBaseline: true,
    })
  scenarios.sort((a, b) => Number(b.isBaseline) - Number(a.isBaseline))

  for (const custom of validCustoms) {
    scenarios.push({
      id: `custom:${custom.id}`,
      kind: 'custom',
      label: custom.label.trim() || undefined,
      text: custom.text.trim(),
      burstEvery: {},
      choices: {},
      isBaseline: false,
    })
  }

  return {
    scenarios,
    totalCount: totalCount + Number(scenarios[0]?.id === 'current'),
    truncated,
  }
}

/**
 * Pin explicit per-member Burst cadences onto an ER calculator config.
 * When `pinAll` is true (during scenario calculation), every member in `burstEvery` gets
 * `'burstEvery'` marked edited so `withRotationEnergy` preserves the scenario's exact cadence.
 * When `pinAll` is false (when applying to the user's team), only `cadence !== 1` stays pinned.
 */
export function withScenarioBurstEvery(
  calculator: TeamOptEnergyCalculator,
  burstEvery: Partial<Record<CharacterKey, number>>,
  pinAll = true
): TeamOptEnergyCalculator {
  const members = { ...calculator.members }
  for (const [ck, cadence] of Object.entries(burstEvery) as [
    CharacterKey,
    number | undefined,
  ][]) {
    if (cadence === undefined) continue
    const member = members[ck]
    if (!member) continue
    const edited = new Set(member.edited ?? [])
    if (pinAll || cadence !== 1) edited.add('burstEvery')
    else edited.delete('burstEvery')
    members[ck] = {
      ...member,
      burstEvery: cadence,
      edited: edited.size ? [...edited] : undefined,
    }
  }
  return { ...calculator, members }
}

/**
 * Rank scenario results best-first:
 * 1) Feasible builds (all ER/stat constraints met, DPS > 0) ahead of unmet/failed builds
 * 2) Higher team DPS first
 * 3) Fewer unmet requirements when both are infeasible
 */
export function rankScenarioResults<
  T extends { dps: number; unmetCount: number; error?: string },
>(results: readonly T[]): T[] {
  return [...results].sort((a, b) => {
    const aOk = !a.error && a.dps > 0 && a.unmetCount === 0
    const bOk = !b.error && b.dps > 0 && b.unmetCount === 0
    if (aOk !== bOk) return aOk ? -1 : 1
    if (!!a.error !== !!b.error) return a.error ? 1 : -1
    if (a.unmetCount !== b.unmetCount) return a.unmetCount - b.unmetCount
    return b.dps - a.dps
  })
}
