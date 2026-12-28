import { REACTION_NAMES } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { resolveInfo, type TeamData } from '@genshin-optimizer/gi/ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { nodeText, type Translator } from './nodeText'

/** A hit as the simulation names it: in English (`label`), with its place in the sheets */
interface NamedHit {
  characterKey: CharacterKey
  path?: readonly string[]
  label: string
}
export type HitLabel = (hit: NamedHit) => string

/** Which of an attack's hits it is, or what gives it: "(2)", "(C6)", "(A1)" */
const mark = (label: string) => / (\((?:\d+|[CA]\d)\))$/.exec(label)?.[1] ?? ''

/** A hit's name as its sheet has it, in the language `tr` reads */
export function localHitLabel(
  teamData: TeamData | undefined,
  tr: Translator
): HitLabel {
  const names = new Map<string, string>()
  return (hit) => {
    const { characterKey, path, label } = hit
    const target = teamData?.[characterKey]?.target
    if (!path || !target) return label
    const key = `${characterKey}|${path.join('.')}|${label}`
    let name = names.get(key)
    if (name === undefined) {
      const node = target.getDisplayAt(path)
      const info = node?.info && resolveInfo(node.info)
      const text = [info?.name, info?.textSuffix]
        .map((part) => nodeText(part, tr).trim())
        .filter(Boolean)
        .join(' ')
      const which = mark(label)
      name = text
        ? which && !text.includes(which)
          ? `${text} ${which}`
          : text
        : label
      names.set(key, name)
    }
    return name
  }
}

/** Each hit's name in the site's language (the simulation's own in English) */
export function useHitLabel(teamData: TeamData | undefined): HitLabel {
  const members = Object.keys(teamData ?? {})
  useTranslation(
    [
      'sheet',
      'sheet_gen',
      'weaponNames_gen',
      'artifactNames_gen',
      ...members.flatMap((ck) => [`char_${ck}`, `char_${ck}_gen`]),
    ],
    { useSuspense: false }
  )
  const { language } = i18n
  const loaded = members.filter((ck) =>
    i18n.hasLoadedNamespace(`char_${ck}_gen`)
  ).length
  return useMemo(
    () =>
      language === 'en' || !language
        ? (hit) => hit.label
        : localHitLabel(
            teamData,
            (key, values) =>
              i18n.t(key, { ...values, defaultValue: '' }) as string
          ),
    [teamData, language, loaded]
  )
}

// juanlab: the hit list's groups in English, every "(…)" a kind of hit (no "(Melt) (Melt)")
/**
 * An attack's name in the hit list, with its reaction: "Frostfall Storm (Melt)". The simulation's
 * attacks already carry it in their description (`rotationAttacks`), so it is added only when
 * missing; adding it again gave "Frostfall Storm (Melt) (Melt)", and the hit list then showed the
 * melting hits as an attack of their own instead of a part of "Frostfall Storm".
 */
export function attackHitLabel(
  a: Pick<TeamOptAttack, 'path' | 'description' | 'reaction'>
): string {
  const base = a.description ?? a.path.join('.')
  if (!a.reaction) return base
  const tag = `(${REACTION_NAMES[a.reaction] ?? a.reaction})`
  return base.endsWith(tag) ? base : `${base} ${tag}`
}

/**
 * Where an attack goes in a member's hit card: the attack's name, and its kinds of hit as its
 * part ("Wing Dance Move (Stellar-Swirl)": "Wing Dance Move", ["Stellar-Swirl"]). Every trailing
 * "(…)" is a kind, so a melting "Flamestrider Charged Attack (Cyclic) (Melt)" is a part of
 * "Flamestrider Charged Attack", beside its "Cyclic" and "Final" hits.
 */
export function attackHitGroup(
  a: Pick<TeamOptAttack, 'path' | 'description' | 'reaction'>
): { name: string; tags: string[] } {
  const label = attackHitLabel(a)
  const tagged = label.match(/^(.*?)((?:\s*\([^()]*\))+)$/)
  if (!tagged || !tagged[1]) return { name: label, tags: [] }
  return {
    name: tagged[1],
    tags: [...tagged[2].matchAll(/\(([^()]*)\)/g)].map((m) => m[1]),
  }
}
