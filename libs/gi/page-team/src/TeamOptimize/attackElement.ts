import { objPathValue } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { resolveInfo } from '@genshin-optimizer/gi/ui'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'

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
  teamData: TeamData | undefined,
  characterKey: CharacterKey,
  attack: TeamOptAttack
): string {
  if (attack.element)
    return attack.element === 'physical'
      ? (attack.infusionAura ?? attack.element)
      : attack.element

  const data = teamData?.[characterKey]?.target
  const node = data
    ? (objPathValue(data.getDisplay(), attack.path) as CalcResult | undefined)
    : undefined
  const info = node?.info ? resolveInfo(node.info) : undefined
  const variant = info?.variant as string | undefined
  const sub = info?.subVariant as string | undefined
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

/** Stellar or Lunar damage (its Lunar reaction), else undefined: they get their own slices */
export function attackKind(
  teamData: TeamData | undefined,
  characterKey: CharacterKey,
  attack: TeamOptAttack
): { kind: 'stellar' } | { kind: 'lunar'; reaction: string } | undefined {
  const data = teamData?.[characterKey]?.target
  const node = data
    ? (objPathValue(data.getDisplay(), attack.path) as CalcResult | undefined)
    : undefined
  const variant = node?.info
    ? (resolveInfo(node.info).variant as string | undefined)
    : undefined
  if (variant?.startsWith('stellar')) return { kind: 'stellar' }
  if (variant?.startsWith('lunar')) return { kind: 'lunar', reaction: variant }
  return undefined
}
