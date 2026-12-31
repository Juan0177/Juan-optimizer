import { objPathValue } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import type { Info, NumNode } from '@genshin-optimizer/gi/wr'
import { infoManager } from '@genshin-optimizer/gi/wr'

/** The members' calculated data */
export type MemberData = Partial<Record<CharacterKey, { target: UIData }>>

/** What a formula's figure is colored by: an element, a reaction */
const colorOf = (info: Info): { variant?: string; subVariant?: string } => {
  const { variant, subVariant, path } = info
  return { variant, subVariant, ...(path && infoManager[path]) }
}

/** The element a hit deals (a reaction's damage counts as the element it deals) */
const REACTION_ELEMENT: Record<string, string> = {
  overloaded: 'pyro',
  burning: 'pyro',
  superconduct: 'cryo',
  electrocharged: 'electro',
  lunarcharged: 'electro',
  stellarconduct: 'electro',
  shattered: 'physical',
  bloom: 'dendro',
  hyperbloom: 'dendro',
  burgeon: 'dendro',
  lunarbloom: 'dendro',
  lunarcrystallize: 'geo',
  crystallize: 'geo',
  stellarswirl: 'anemo',
}

const ELEMENTS = [
  'pyro',
  'hydro',
  'electro',
  'cryo',
  'anemo',
  'geo',
  'dendro',
  'physical',
] as const

/** Use the played hit's element when the attack came from a simulation. */
export function attackElement(
  teamData: MemberData | undefined,
  characterKey: CharacterKey,
  attack: TeamOptAttack
): string {
  if (attack.element)
    return attack.element === 'physical'
      ? (attack.infusionAura ?? attack.element)
      : attack.element

  const data = teamData?.[characterKey]?.target
  const node = data?.getDisplayAt(attack.path)
  const { variant, subVariant: sub } = node?.info ? colorOf(node.info) : {}
  if (!variant) return 'physical'
  if (variant === 'physical' && attack.infusionAura) return attack.infusionAura
  if (variant === 'swirl')
    return sub && (ELEMENTS as readonly string[]).includes(sub) ? sub : 'anemo'
  if (
    (variant === 'stellarconduct' || variant === 'stellarswirl') &&
    sub === 'cryo'
  )
    return 'cryo'
  if ((ELEMENTS as readonly string[]).includes(variant)) return variant
  return REACTION_ELEMENT[variant] ?? 'physical'
}

/** The variant on a formula's branches: the one its display shows, or one a condition turns on */
function branchVariant(data: UIData, node: NumNode): string | undefined {
  const variant = data.get(node).info?.variant
  if (variant) return variant
  if (node.operation === 'match' || node.operation === 'threshold')
    return (
      branchVariant(data, node.operands[2]) ??
      branchVariant(data, node.operands[3])
    )
  return undefined
}

/** Stellar or Lunar damage (its Lunar reaction), else undefined: they get their own slices */
export function attackKind(
  teamData: MemberData | undefined,
  characterKey: CharacterKey,
  attack: TeamOptAttack
): { kind: 'stellar' } | { kind: 'lunar'; reaction: string } | undefined {
  const data = teamData?.[characterKey]?.target
  const node = data?.getDisplayAt(attack.path)
  // (an attack's own states can turn on a branch the team's display has off: Vesna's Spirit Blades
  // are Stellar Swirl DMG only under the Stellar Radiance each hit records)
  const formula = data?.data
    .map((d) => objPathValue(d.display, attack.path) as NumNode | undefined)
    .find((n) => n?.operation)
  const variant =
    (node?.info && colorOf(node.info).variant) ??
    (formula ? branchVariant(data!, formula) : undefined)
  if (variant?.startsWith('stellar')) return { kind: 'stellar' }
  if (variant?.startsWith('lunar')) return { kind: 'lunar', reaction: variant }
  return undefined
}
