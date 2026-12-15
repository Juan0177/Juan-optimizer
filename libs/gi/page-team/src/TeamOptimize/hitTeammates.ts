import {
  hitFormulaParts,
  partTerms,
} from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'

/**
 * What other members add to a hit, as its stats show it: the terms of its formula's parts that
 * another member gives (Bennett's ATK, a teammate's RES shred), each once with its value
 */
export function teammateTerms(
  hit: CalcResult,
  attacker: CharacterKey
): CalcResult[] {
  // (a Traveler's source carries its gender: "TravelerGeoF")
  const own = (source: string | undefined) =>
    !source ||
    source === attacker ||
    (attacker.startsWith('Traveler') && source.startsWith(attacker))
  const terms: CalcResult[] = []
  const seen = new Set<CalcResult>()
  for (const part of hitFormulaParts(hit).parts)
    for (const term of partTerms(part))
      if (!seen.has(term) && !own(term.info.source)) {
        seen.add(term)
        terms.push(term)
      }
  return terms
}
