import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'

/**
 * Every stat in a hit's formula, by its key ("atk_", "electro_critRate_", "eleMas"): inside its
 * parts too (EM in a transformative multiplier, ER in a DMG Bonus that scales with it). A
 * teammate's buff is the stat it raises, not what it is worked out from: its formula reads the
 * teammate's own stats (Kazuha's EM in his DMG Bonus), not the attacker's.
 */
export function statsUsed(
  hit: CalcResult | undefined,
  attacker: CharacterKey
): ReadonlySet<string> | undefined {
  if (!hit) return undefined
  const out = new Set<string>()
  const seen = new Set<CalcResult>()
  // (a Traveler's source carries its gender: "TravelerGeoF")
  const own = (source: string | undefined) =>
    !source ||
    source === attacker ||
    (attacker.startsWith('Traveler') && source.startsWith(attacker))
  const walk = (node: CalcResult) => {
    if (seen.has(node)) return
    seen.add(node)
    if (node.info?.path) out.add(node.info.path)
    if (node.info?.asConst && !own(node.info.source)) return
    for (const op of node.meta?.ops ?? []) walk(op)
  }
  walk(hit)
  return out
}
