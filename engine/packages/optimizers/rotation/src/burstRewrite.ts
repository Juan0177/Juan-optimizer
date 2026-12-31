import type {
  RotationAction,
  RotationMember,
  SyntaxNode,
} from '@genshin-optimizer/engine/sim'
import {
  nodeWord,
  parseRotation,
  rewriteRotation,
  stepSyntax,
  withoutMarks,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { anyBurst, wordActions } from './rotationWordParts'

/** How often a member's Burst is used: every rotation (1), every 2nd or 3rd, or never (0) */
export type BurstCadence = 1 | 2 | 3 | 0
export const BURST_CADENCES: readonly BurstCadence[] = [1, 2, 3, 0]

/** A member's Burst cadence, and what is played in its place in the rotations without it */
export interface BurstChoice {
  cadence: BurstCadence
  /** "N4", "N2 CA"; '': nothing. Undefined: what is written for it ("Q/N4": "N4") */
  instead?: string
  /** The text says the cadence too ("Q[every=2]/N4"): for who can't set it on the ER calculator */
  isSaid?: boolean
}

/** What members' Bursts are changed to: the others' stay as they are */
export type BurstChoices = Partial<Record<CharacterKey, BurstChoice>>

/** Actions with single spaces between them */
export const cleanAlternative = (instead: string) =>
  instead.trim().replace(/\s+/g, ' ')

/** Whether a member can play these actions in its Burst's place (none: always); else why not */
export function validateInsteadAction(
  characterKey: CharacterKey,
  name: string,
  instead: string
): { valid: boolean; error?: string } {
  const cleaned = cleanAlternative(instead)
  if (!cleaned) return { valid: true }
  const read = (actions: string) =>
    parseRotation(`${name} ${actions}`, [{ characterKey, name }])
  const { warnings, steps } = read(cleaned)
  if (warnings.length) return { valid: false, error: warnings[0] }
  if (!steps[0]?.actions.length)
    return { valid: false, error: `"${cleaned}" is not a valid action` }
  // (one visit of the member's own, as it is written in the Burst's place: no arrow, no loop back)
  const written = read(`Q/[${cleaned}]`)
  if (written.warnings.length || written.steps.length !== 1 || written.loopsTo)
    return { valid: false, error: `"${cleaned}": one step of actions, no "->"` }
  return { valid: true }
}

/** A Burst's text without its "?" and how often it was written for: the choice says that */
const plainBurst = (text: string) =>
  withoutMarks(text).replace(/\[\s*every\s*=[^\]]*\]/gi, '')

/** The cadence as the text says it, where it has to */
const saidOf = ({ cadence, isSaid }: BurstChoice) =>
  isSaid && cadence > 1 ? `[every=${cadence}]` : ''

/** One word (as the parser reads it) with its Bursts used as often as chosen */
export function rewriteBurstWord(
  word: string,
  characterKey: CharacterKey,
  choice: BurstChoice,
  said = saidOf(choice)
): string[] {
  const chosen = cleanAlternative(choice.instead ?? '')
  const chosenWords = chosen ? chosen.split(' ') : []
  /** What is played in a Burst's place, with `own` written for it */
  const insteadOf = (own: string[]) =>
    choice.instead === undefined ? own : chosenWords
  /** Words as one after "/" ("N4", "[N2 CA]") */
  const oneWord = (words: string[]) =>
    words.length > 1 ? `[${words.join(' ')}]` : words[0]
  /**
   * A Burst with its written fallback (`own`, rewritten): every rotation, plain; every Nth, with
   * what is played in its place; never, that alone
   */
  const burst = (text: string, own: string[] = []) => {
    if (choice.cadence === 1) return [plainBurst(text)]
    const words = insteadOf(own)
    if (choice.cadence === 0) return words
    const lead = `${plainBurst(text)}${said}`
    return [words.length ? `${lead}/${oneWord(words)}` : lead]
  }
  /** A Skill or dash with what is left to play when it is not ready ("E/E" is "E") */
  const orElse = (lead: string, words: string[]) => {
    const alt = oneWord(words)
    if (!alt) return /[?!]/.test(lead) ? lead : `${lead}?`
    return alt === withoutMarks(lead) ? alt : `${lead}/${alt}`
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
          return [orElse(lead, own)]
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
        return [...before, orElse(leadText, otherwise), ...after]
      }
    }
  }
  /**
   * A group led by the Burst: every rotation, all of it; every Nth, the group with what is played
   * in its place; never, that alone. A Skill's: the Bursts in it and in its fallback rewritten
   */
  const group = (
    s: string,
    node: Extract<SyntaxNode, { type: 'bracket' }>,
    otherwise: SyntaxNode[] | undefined
  ) => {
    const [lead, ...rest] = node.body
    if (lead?.type === 'action' && lead.action.kind === 'burst') {
      const restWords = rest.flatMap((n) => rewrite(s, n))
      const head = plainBurst(lead.action.text)
      if (choice.cadence === 1) return [head, ...restWords]
      const words = insteadOf(
        inner(otherwise ?? []).flatMap((n) => rewrite(s, n))
      )
      if (choice.cadence === 0) return words
      const every = said && `${head}${node.ternary ? '?' : ''}${said}`
      return [groupText(node.ternary, [every || head, ...restWords], words)]
    }
    const then = node.body.flatMap((n) => rewrite(s, n))
    const alt = inner(otherwise ?? []).flatMap((n) => rewrite(s, n))
    return then.length
      ? [groupText(node.ternary, then, alt, node.patience)]
      : alt
  }
  return stepSyntax(word, characterKey).nodes.flatMap((n) => rewrite(word, n))
}

/** A group written back, in the form it was written ("[Q N1]?/[N2]" or "[Q? N1 : N2]") */
function groupText(
  ternary: boolean,
  then: string[],
  alt: string[],
  patience?: string
) {
  const [lead, ...rest] = then
  // (a Skill keeps its "!": "[E! Q : N2]")
  if (ternary)
    return `[${[/[?!]/.test(lead) ? lead : `${lead}?`, ...rest].join(' ')}${alt.length ? ` : ${alt.join(' ')}` : ''}]${patience ? `?${patience}` : ''}`
  return `[${then.join(' ')}]?${patience ?? ''}${alt.length ? `/[${alt.join(' ')}]` : ''}`
}

/**
 * A step's actions with its Bursts used as often as chosen, the rest as written; undefined when
 * that changes nothing. A Burst that decides a block (`lead`) every Nth rotation stays "Q?"
 */
function rewriteStep(
  actions: string,
  characterKey: CharacterKey,
  choice: BurstChoice,
  lead: RotationAction | undefined
): string | undefined {
  let gate = lead?.kind === 'burst' && choice.cadence > 1
  let out = ''
  let at = 0
  for (const node of stepSyntax(actions, characterKey).nodes) {
    const word = nodeWord(actions, node)
    const played = word === undefined ? [] : wordActions([word], characterKey)
    if (word === undefined || !anyBurst(played)) continue
    const isGate = gate && played[0].kind === 'burst' && !!played[0].optional
    if (isGate) gate = false
    const said = saidOf(choice)
    if (isGate && !said) continue
    // (a block goes by a "?": its Burst keeps it, and what is written for it)
    const next = (
      isGate
        ? rewriteBurstWord(
            word,
            characterKey,
            { ...choice, instead: undefined },
            `?${said}`
          )
        : rewriteBurstWord(word, characterKey, choice)
    ).join(' ')
    if (next === word) continue
    // (never glued to the actions beside it: "EQN3" is "E Q/N4 N3")
    const before = out + actions.slice(at, node.from)
    const space = before && !/\s$/.test(before) ? ' ' : ''
    out = next ? before + space + next : before.trimEnd()
    at = node.to
    if (at < actions.length && !/\s/.test(actions[at])) out += ' '
  }
  if (!at) return undefined
  out += actions.slice(at)
  return stepSyntax(out, characterKey).actions.length ? out.trim() : ''
}

/**
 * A rotation with members' Bursts used as often as chosen: every rotation, plain ("Q?" is "Q");
 * every 2nd or 3rd, with what is played without it ("Q/N4") and the cadence itself set on the ER
 * calculator (`withScenarioBurstEvery`); never, with that in its place. Everything else stays as
 * it is written. Empty: nothing is left to play.
 */
export const rewriteBursts = (
  text: string,
  names: readonly RotationMember[],
  choices: BurstChoices
): string =>
  rewriteRotation(text, names, {
    step: (characterKey, actions, gate) => {
      const choice = choices[characterKey]
      return choice && rewriteStep(actions, characterKey, choice, gate)
    },
    part: (characterKey, gate) => {
      const cadence = choices[characterKey]?.cadence
      if (cadence === undefined || gate.kind !== 'burst') return undefined
      return cadence === 1 ? 'then' : cadence === 0 ? 'else' : undefined
    },
  })
