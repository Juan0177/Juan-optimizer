// juanlab: the first rotations of KQM's and Prydwen's guides, the steps before the loop played only once
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { writtenParts } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import firstRotations from './firstRotations.json'

/** What a team of a guide plays before its loop, "First rotation only" there */
export interface FirstRotationStart {
  members: CharacterKey[]
  /** Its steps, led by the character keys */
  start: string
  /** The guide's page */
  guide: string
  /** Whose guide, if not KQM's */
  site?: 'prydwen'
}

export interface TeamStart extends FirstRotationStart {
  /** Written for exactly these members */
  exact: boolean
}

const STARTS = firstRotations as FirstRotationStart[]

type Guide = Pick<FirstRotationStart, 'guide' | 'site'>

export const guideUrl = ({ guide, site }: Guide) =>
  site === 'prydwen'
    ? `https://www.prydwen.gg/genshin-impact/characters/${guide}`
    : `https://keqingmains.com/q/${guide}-quickguide/`

export const guideSite = ({ site }: Guide) =>
  site === 'prydwen' ? 'Prydwen' : 'KQM'

/** The starts offered for a team at most */
const MAX_STARTS = 4
/** Members a guide's team has to have in common for its start to be offered */
const MIN_SHARED = 2

/**
 * The starts a team can play, each once: those of its own guides, then of the teams that have most
 * of its members. Everyone who acts in one is in the team
 */
export function startsFor(members: readonly CharacterKey[]): TeamStart[] {
  const shared = (s: FirstRotationStart) =>
    s.members.filter((k) => members.includes(k)).length
  const seen = new Set<string>()
  return STARTS.filter((s) =>
    s.start
      .split(' -> ')
      .every((step) => members.includes(step.split(' ')[0] as CharacterKey))
  )
    .map((s, i) => ({ s, i, n: shared(s) }))
    .filter(({ n }) => n >= MIN_SHARED)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .flatMap(({ s, n }) => {
      if (seen.has(s.start)) return []
      seen.add(s.start)
      return [{ ...s, exact: n === members.length && n === s.members.length }]
    })
    .slice(0, MAX_STARTS)
}

/** Skirk's in her Seven-Phase Flash asks for no Energy, nor for Serpent's Subtlety */
const isFree = (characterKey: CharacterKey, before: string) =>
  characterKey === 'Skirk' && /E/.test(before)

const BURST = /Q(?:\[[^\]]*\])?[?!]?/g

/**
 * A rotation as a fight that starts with no Energy plays it: without its Bursts, nor the steps that
 * had nothing else (`keepFree`: but those that take none). Undefined: its Bursts are in conditions or have a fallback
 */
export function withoutBursts(
  text: string,
  names: readonly RotationMember[],
  keepFree = true
): string | undefined {
  if (/[{}|]/.test(text)) return undefined
  const { s, parts } = writtenParts(text, names)
  const steps: string[] = []
  for (const { from, to, head } of parts) {
    const step = s.slice(from, to).trim()
    if (!step) continue
    if (!head) return undefined
    const actions = s.slice(head.restFrom, to)
    // (its settings aside, a bracket is a group, and one with a Burst is not only the Burst)
    const plain = actions.replace(/([A-Z]\d?)\[[^\]]*\]/g, '$1')
    if (/[[(][^\])]*Q|Q[?!]?\s*\/|\/\s*Q/.test(plain)) return undefined
    const left = actions
      .replace(BURST, (burst, at: number) =>
        keepFree && isFree(head.characterKey, actions.slice(0, at))
          ? burst
          : ' '
      )
      .replace(/\s+/g, ' ')
      .trim()
    if (left || !actions.trim())
      steps.push(`${s.slice(from, head.restFrom).trim()} ${left}`.trim())
  }
  return steps.length ? steps.join(' -> ') : undefined
}

/**
 * The first rotation: `start`, then the loop as it is. Undefined: the loop begins with who the start
 * ends with, so it has it already
 */
export function withStart(
  start: string,
  loop: string,
  names: readonly RotationMember[]
): string | undefined {
  const heads = (text: string) =>
    writtenParts(text, names).parts.flatMap((p) => p.head?.characterKey ?? [])
  const first = heads(loop)[0]
  return !first || heads(start).at(-1) === first
    ? undefined
    : `${start} -> ${loop.trim()}`
}
