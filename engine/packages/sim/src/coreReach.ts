import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimHit } from './types'

/**
 * How many of the Dendro Cores an Electro or Pyro attack reaches (0 to 1), by its path or the
 * path's first part; an attack not listed reaches them all. A core lies beside the enemy (gcsim:
 * 2 m wide, its centre 0.5 m off the enemy's edge), so a hit on the enemy alone, like Oz's, only
 * bursts one that is in the way, and one swung from the front only those on the near side.
 * Computed from the attacks' shapes in gcsim (kqmsim for characters it lacks) against KQM's
 * standard enemy.
 */
const CORE_REACH: Partial<Record<CharacterKey, Record<string, number>>> = {
  Amber: { 'burst.dmgPerWave': 0.83, charged: 0.12, constellation1: 0.12 },
  Arlecchino: { 'skill.sigilDmg': 0, 'skill.spikeDmg': 0.34 },
  Beidou: { 'burst.lightningDmg': 0 },
  Bennett: {
    charged: 0.66,
    'normal.0': 0.56,
    'normal.1': 0.56,
    'normal.2': 0.57,
    'normal.4': 0.86,
  },
  Chasca: { skill: 0, passive2: 0, burst: 0 },
  Chevreuse: { 'burst.shellDmg': 0.46 },
  Clorinde: { constellation1: 0.51, 'skill.piercingDmg': 0.78 },
  Cyno: { passive1: 0 },
  Danica: { burst: 0.61, skill: 0.61 },
  Diluc: {
    'burst.dotDmg': 0.88,
    'normal.0': 0.72,
    'normal.1': 0.66,
    'normal.2': 0.72,
    'normal.3': 0.81,
  },
  Dori: { normal: 0.72 },
  Fischl: {
    'burst.dmg': 0.34,
    charged: 0.12,
    constellation6: 0.29,
    passive2: 0.5,
    'skill.ozDmg': 0.12,
  },
  Flins: { 'skill.ca': 0.8, 'skill.na1': 0.86, 'skill.na2': 0.69 },
  HuTao: { 'normal.4': 0.86, 'skill.dmg': 0 },
  Keqing: {
    constellation1: 0.8,
    'normal.0': 0.65,
    'normal.1': 0.58,
    'normal.2': 0.85,
    'skill.thunderclap': 0.74,
  },
  KujouSara: { 'burst.stormcluster': 0.52, charged: 0.12 },
  LanYan: { passive1: 0 },
  Lisa: { charged: 0.92, 'skill.stack0': 0 },
  Lyney: { 'burst.dmg': 0, charged: 0.12 },
  Mavuika: { 'skill.chargedCyclicDmg': 0, 'skill.sprintDmg': 0.59 },
  Mitya: { 'skill.holdDmg': 0 },
  Ororon: { charged: 0.12, constellation6: 0, passive1: 0 },
  Sayu: { skill: 0 },
  Sethos: { burst: 0.61, charged: 0.61 },
  TravelerElectro: { 'skill.dmg': 0.19 },
  TravelerPyro: {
    charged: 0.66,
    'normal.0': 0.74,
    'normal.1': 0.64,
    'normal.2': 0.62,
    'normal.3': 0.62,
    'normal.4': 0.74,
    'skill.blazingDmg': 0.73,
    'skill.scorchingDmg': 0.9,
  },
  Varesa: { 'normal.0': 0.77, 'normal.2': 0.74, skill: 0.31 },
  Xiangling: { burst: 0.74 },
  YaeMiko: { lockedPassive: 0.5, normal: 0.78, skill: 0.5 },
  Yoimiya: { charged: 0.12, constellation6: 0.12, normal: 0.12 },
}

/**
 * Small circles on the enemy (0.5 m): the cores they just touch may lie on any side, not only on
 * the player's
 */
const ANY_SIDE = new Set([
  'Fischl.passive2',
  'YaeMiko.lockedPassive',
  'YaeMiko.skill',
])

/** Which cores a hit reaches: `share` of them, the widest attack of a `side` all that others do */
export interface CoreReach {
  share: number
  side: 'player' | 'any'
}

export function coreReach({
  characterKey,
  path,
}: Pick<SimHit, 'characterKey' | 'path'>): CoreReach {
  const own = CORE_REACH[characterKey]
  return {
    share: own?.[path.join('.')] ?? own?.[path[0]] ?? 1,
    side: ANY_SIDE.has(`${characterKey}.${path[0]}`) ? 'any' : 'player',
  }
}
