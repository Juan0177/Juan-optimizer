import { hitFormulaParts } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterSheetKeys } from '@genshin-optimizer/gi/consts'
import type { CalcResult } from '@genshin-optimizer/gi/uidata'

/**
 * What other members add to a hit, as its stats show it: the values another member gives inside
 * its formula's parts (Bennett's ATK, Elegy's ATK% and Elemental Mastery, a teammate's RES
 * shred), each once with its value
 */
export function teammateTerms(
  hit: CalcResult,
  attacker: CharacterKey
): CalcResult[] {
  // (a Traveler's source carries its gender: "TravelerGeoF". A weapon's or set's source is the
  // attacker's own gear: a teammate's gear buffs carry the teammate's name.)
  const fromTeammate = (source: string) =>
    source === 'resonance' ||
    source === 'reaction' ||
    ((allCharacterSheetKeys as readonly string[]).includes(source) &&
      source !== attacker &&
      !(attacker.startsWith('Traveler') && source.startsWith(attacker)))
  const terms: CalcResult[] = []
  const listed = new Set<string>()
  const visited = new Set<CalcResult>()
  const walk = (node: CalcResult) => {
    if (visited.has(node)) return
    visited.add(node)
    const { path, source } = node.info ?? {}
    if (path && source) {
      const key = `${path}|${source}|${node.value}`
      if (fromTeammate(source) && node.value !== 0 && !listed.has(key)) {
        listed.add(key)
        terms.push(node)
      }
      return
    }
    for (const op of node.meta.ops) walk(op)
  }
  for (const part of hitFormulaParts(hit).parts) walk(part)
  return terms
}
