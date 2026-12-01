import { objKeyMap } from '@genshin-optimizer/common/util'
import type {
  CharacterKey,
  CharacterSheetKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import type { Data, DisplaySub } from '@genshin-optimizer/gi/wr'
import { equal, inferInfoMut, mergeData } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dmgNode } from '../dataUtil'
import { anemo } from './anemo'
import { cryo } from './cryo'
import { dendro } from './dendro'
import { electro } from './electro'
import { geo } from './geo'
import { hydro } from './hydro'
import { pyro } from './pyro'

type ElementFormulas<E extends { data: Data }> = (
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) => E

function travelerFormulas<E extends { data: Data }>(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  elementFormulas: ElementFormulas<E>
) {
  const skillParam_gen = allStats.char.skillParam[key]
  const dm = {
    normal: {
      hitArr: [
        skillParam_gen.auto[0] as number[],
        skillParam_gen.auto[1] as number[],
        skillParam_gen.auto[2] as number[],
        skillParam_gen.auto[3] as number[],
        skillParam_gen.auto[4] as number[],
      ],
    },
    charged: {
      hit1: skillParam_gen.auto[5] as number[],
      hit2: skillParam_gen.auto[6] as number[],
      stamina: skillParam_gen.auto[7][0],
    },
    plunging: {
      dmg: skillParam_gen.auto[8] as number[],
      low: skillParam_gen.auto[9] as number[],
      high: skillParam_gen.auto[10] as number[],
    },
    lockedPassive: {
      anemo: skillParam_gen.lockedPassive![0][0],
      geo: skillParam_gen.lockedPassive![1][0],
      electro: skillParam_gen.lockedPassive![2][0],
      dendro: skillParam_gen.lockedPassive![3][0],
      hydro: skillParam_gen.lockedPassive![4][0],
      pyro: skillParam_gen.lockedPassive![5][0],
      cryo: skillParam_gen.lockedPassive![6][0],
    },
  } as const

  const [condBonusCannedPath, condBonusCanned] = cond('Traveler', 'bonusCanned')
  const bonusCanned_base_atk = equal(condBonusCanned, 'on', 3, {
    path: 'atk',
    prefix: 'base',
  })
  const [condBonusSkirk1Path, condBonusSkirk1] = cond('Traveler', 'bonusSkirk1')
  const bonusSkirk1_base_atk = equal(condBonusSkirk1, 'on', 7, {
    path: 'atk',
    prefix: 'base',
  })
  const [condBonusSkirk2Path, condBonusSkirk2] = cond('Traveler', 'bonusSkirk2')
  const bonusSkirk2_eleMas = equal(condBonusSkirk2, 'on', 15, {
    path: 'eleMas',
    prefix: 'base',
  })
  const [condBonusSkirk3Path, condBonusSkirk3] = cond('Traveler', 'bonusSkirk3')
  const bonusSkirk3_base_hp = equal(condBonusSkirk3, 'on', 50, {
    path: 'hp',
    prefix: 'base',
  })

  const [condLockedPassivePath, condLockedPassive] = cond(
    'Traveler',
    'lockedPassive'
  )
  const allEleConds = objKeyMap(
    ['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo'],
    (ele) => {
      // The state is set from the team's elements (calc/wr's api.ts)
      const [path, value] = cond('Traveler', `traveler${ele}`)
      const buff = equal(
        condLockedPassive,
        'on',
        equal(value, 'on', dm.lockedPassive[ele])
      )
      return { path, value, buff }
    }
  )
  const baseData: Data = mergeData([
    {
      base: {
        atk: bonusCanned_base_atk,
        hp: bonusSkirk3_base_hp,
      },
      premod: {
        eleMas: bonusSkirk2_eleMas,
      },
    },
    {
      base: {
        atk: bonusSkirk1_base_atk,
      },
    },
    inferInfoMut({
      premod: {
        critRate_: allEleConds.anemo.buff,
        def_: allEleConds.geo.buff,
        enerRech_: allEleConds.electro.buff,
        eleMas: allEleConds.dendro.buff,
        hp_: allEleConds.hydro.buff,
        atk_: allEleConds.pyro.buff,
        critDMG_: allEleConds.cryo.buff,
      },
    }),
  ])

  const dmgFormulas = {
    normal: Object.fromEntries(
      dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
    ),
    charged: {
      dmg1: dmgNode('atk', dm.charged.hit1, 'charged'),
      dmg2: dmgNode('atk', dm.charged.hit2, 'charged'),
    },
    plunging: Object.fromEntries(
      Object.entries(dm.plunging).map(([key, value]) => [
        key,
        dmgNode(
          'atk',
          value,
          key === 'dmg' ? 'plunging_collision' : 'plunging_impact'
        ),
      ])
    ),
  } as const

  const element = elementFormulas(key, charKey, dmgFormulas)
  const data = mergeData([element.data, baseData])
  return {
    allEleConds,
    bonusCanned_base_atk,
    bonusSkirk1_base_atk,
    bonusSkirk2_eleMas,
    bonusSkirk3_base_hp,
    condBonusCanned,
    condBonusCannedPath,
    condBonusSkirk1,
    condBonusSkirk1Path,
    condBonusSkirk2,
    condBonusSkirk2Path,
    condBonusSkirk3,
    condBonusSkirk3Path,
    condLockedPassive,
    condLockedPassivePath,
    data,
    dm,
    dmgFormulas,
    element,
  }
}
export type TravelerFormulas<E extends { data: Data }> = ReturnType<
  typeof travelerFormulas<E>
>

export const TravelerAnemoF = travelerFormulas(
  'TravelerAnemoF',
  'TravelerAnemo',
  anemo
)
export const TravelerAnemoM = travelerFormulas(
  'TravelerAnemoM',
  'TravelerAnemo',
  anemo
)
export const TravelerCryoF = travelerFormulas(
  'TravelerCryoF',
  'TravelerCryo',
  cryo
)
export const TravelerCryoM = travelerFormulas(
  'TravelerCryoM',
  'TravelerCryo',
  cryo
)
export const TravelerDendroF = travelerFormulas(
  'TravelerDendroF',
  'TravelerDendro',
  dendro
)
export const TravelerDendroM = travelerFormulas(
  'TravelerDendroM',
  'TravelerDendro',
  dendro
)
export const TravelerElectroF = travelerFormulas(
  'TravelerElectroF',
  'TravelerElectro',
  electro
)
export const TravelerElectroM = travelerFormulas(
  'TravelerElectroM',
  'TravelerElectro',
  electro
)
export const TravelerGeoF = travelerFormulas('TravelerGeoF', 'TravelerGeo', geo)
export const TravelerGeoM = travelerFormulas('TravelerGeoM', 'TravelerGeo', geo)
export const TravelerHydroF = travelerFormulas(
  'TravelerHydroF',
  'TravelerHydro',
  hydro
)
export const TravelerHydroM = travelerFormulas(
  'TravelerHydroM',
  'TravelerHydro',
  hydro
)
export const TravelerPyroF = travelerFormulas(
  'TravelerPyroF',
  'TravelerPyro',
  pyro
)
export const TravelerPyroM = travelerFormulas(
  'TravelerPyroM',
  'TravelerPyro',
  pyro
)
