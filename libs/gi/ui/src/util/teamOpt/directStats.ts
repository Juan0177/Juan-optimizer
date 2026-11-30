import type {
  ArtCharDatabase,
  BuildTc,
  DirectStatKey,
  DirectStats,
} from '@genshin-optimizer/gi/db'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { getCharDataBundle } from '../../hooks/useTeamData'
import { getBuildTcArtifactData, getBuildTcWeaponData } from '../getBuildTcData'

/**
 * Derive a build's fixed stat contributions from its unbuffed totals. Keep the character's base
 * stats and weapon and set formulas, so conditional effects and later upgrades can still change
 * the totals during a rotation. A missing field uses the build's unbuffed value.
 */
export function calibrateDirectStats(
  database: ArtCharDatabase,
  build: BuildTc,
  totals: DirectStats['totals']
): DirectStats | undefined {
  const { characterKey } = build
  const character = build.character ?? database.chars.get(characterKey)
  if (!character) return undefined
  const weapon = getBuildTcWeaponData(build)
  const adjustments: DirectStats['adjustments'] = {}
  const directStats = { totals, adjustments }
  const arts = { ...build, directStats }
  const entries = Object.entries(totals) as [DirectStatKey, number][]
  if (!entries.length || entries.some(([, value]) => !Number.isFinite(value)))
    return undefined

  // A stat contribution may affect another total (for example, HP can contribute to ATK).
  // Recompute the neutral sheet after applying each round of corrections.
  for (let pass = 0; pass <= entries.length; pass++) {
    const bundle = getCharDataBundle(
      database,
      false,
      0,
      {
        ...character,
        key: characterKey,
        infusionAura: undefined,
        customMultiTargets: [],
        conditional: { resonance: {}, reaction: {} },
        bonusStats: {},
        enemyOverride: {},
        hitMode: 'avgHit',
        reaction: undefined,
      },
      weapon,
      getBuildTcArtifactData(arts)
    )
    if (!bundle) return undefined
    const data = uiDataForTeam(
      { [characterKey]: bundle.data },
      database.gender,
      characterKey
    )[characterKey]?.target
    if (!data) return undefined

    let fits = true
    for (const [key, target] of entries) {
      const current =
        data.get(uiInput.total[key]).value * (key.endsWith('_') ? 100 : 1)
      if (!Number.isFinite(current)) return undefined
      const change = target - current
      if (Math.abs(change) <= 0.000001) continue
      adjustments[key] = (adjustments[key] ?? 0) + change
      fits = false
    }
    if (fits) return directStats
  }
  return undefined
}
