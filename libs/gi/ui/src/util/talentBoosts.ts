import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ICachedCharacter } from '@genshin-optimizer/gi/db'
import { getCharSheet } from '@genshin-optimizer/gi/sheets'
import { computeUIData } from '@genshin-optimizer/gi/uidata'
import { constant, input } from '@genshin-optimizer/gi/wr'

export type TalentLevels = Record<'auto' | 'skill' | 'burst', number>
const known = new Map<string, TalentLevels>()

/**
 * What a character's own kit adds to each talent level (C3 and C5, a passive), from its sheet alone:
 * a list shows it for everyone without working out anyone's stats
 */
export function talentBoosts(
  {
    key,
    constellation,
    ascension,
  }: Pick<ICachedCharacter, 'key' | 'constellation' | 'ascension'>,
  gender: GenderKey
): TalentLevels {
  const id = [key, constellation, ascension, gender].join()
  const cached = known.get(id)
  if (cached) return cached
  const sheet = getCharSheet(key, gender)?.data
  const levels = {
    constellation: constant(constellation),
    asc: constant(ascension),
  }
  const data = computeUIData([
    ...(sheet ? [sheet, sheet.teamBuff ?? {}] : []),
    levels,
  ])
  const boosts = {
    auto: data.get(input.premod.autoBoost).value || 0,
    skill: data.get(input.premod.skillBoost).value || 0,
    burst: data.get(input.premod.burstBoost).value || 0,
  }
  known.set(id, boosts)
  return boosts
}
