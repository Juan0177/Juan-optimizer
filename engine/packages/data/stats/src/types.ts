import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterSkillKey,
  ElementKey,
  LocationCharacterKey,
  MainStatKey,
  NonTravelerCharacterKey,
  RegionKey,
  SubstatKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'

export type CharacterGrowCurveKey =
  | 'GROW_CURVE_HP_S4'
  | 'GROW_CURVE_ATTACK_S4'
  | 'GROW_CURVE_HP_S5'
  | 'GROW_CURVE_ATTACK_S5'

export type WeaponGrowCurveKey =
  | 'GROW_CURVE_ATTACK_101'
  | 'GROW_CURVE_ATTACK_102'
  | 'GROW_CURVE_ATTACK_103'
  | 'GROW_CURVE_ATTACK_104'
  | 'GROW_CURVE_ATTACK_105'
  | 'GROW_CURVE_CRITICAL_101'
  | 'GROW_CURVE_ATTACK_201'
  | 'GROW_CURVE_ATTACK_202'
  | 'GROW_CURVE_ATTACK_203'
  | 'GROW_CURVE_ATTACK_204'
  | 'GROW_CURVE_ATTACK_205'
  | 'GROW_CURVE_CRITICAL_201'
  | 'GROW_CURVE_ATTACK_301'
  | 'GROW_CURVE_ATTACK_302'
  | 'GROW_CURVE_ATTACK_303'
  | 'GROW_CURVE_ATTACK_304'
  | 'GROW_CURVE_ATTACK_305'
  | 'GROW_CURVE_CRITICAL_301'

export type StatKey =
  | 'hp'
  | 'hp_'
  | 'atk'
  | 'atk_'
  | 'def'
  | 'def_'
  | 'critRate_'
  | 'critDMG_'
  | 'eleMas'
  | 'enerRech_'
  | 'heal_'
  | 'physical_dmg_'
  | 'electro_dmg_'
  | 'geo_dmg_'
  | 'pyro_dmg_'
  | 'hydro_dmg_'
  | 'cryo_dmg_'
  | 'anemo_dmg_'
  | 'dendro_dmg_'
  | 'dmg_'
  | 'shield_'

export type MaterialTypeKey =
  | 'MATERIAL_FAKE_ABSORBATE'
  | 'MATERIAL_ADSORBATE'
  | 'MATERIAL_CONSUME'
  | 'MATERIAL_TALENT'
  | 'MATERIAL_AVATAR'
  | 'MATERIAL_CHEST'
  | 'MATERIAL_NOTICE_ADD_HP'
  | 'MATERIAL_EXCHANGE'
  | 'MATERIAL_WOOD'
  | 'MATERIAL_HOME_SEED'
  | 'MATERIAL_QUEST'
  | 'MATERIAL_CRICKET'
  | 'MATERIAL_WIDGET'
  | 'MATERIAL_FOOD'
  | 'MATERIAL_EXP_FRUIT'
  | 'MATERIAL_WEAPON_EXP_STONE'
  | 'MATERIAL_AVATAR_MATERIAL'
  | 'MATERIAL_RELIQUARY_MATERIAL'
  | 'MATERIAL_ELEM_CRYSTAL'
  | 'MATERIAL_CONSUME_BATCH_USE'
  | 'MATERIAL_FISH_BAIT'
  | 'MATERIAL_CHEST_BATCH_USE'
  | 'MATERIAL_SELECTABLE_CHEST'
  | 'MATERIAL_FLYCLOAK'
  | 'MATERIAL_SEA_LAMP'
  | 'MATERIAL_CHANNELLER_SLAB_BUFF'
  | 'MATERIAL_FISH_ROD'
  | 'MATERIAL_NAMECARD'
  | 'MATERIAL_COSTUME'
  | 'MATERIAL_FURNITURE_SUITE_FORMULA'
  | 'MATERIAL_FURNITURE_FORMULA'
  | null

export type CharacterDataGen = {
  key: LocationCharacterKey
  ele?: ElementKey | undefined
  region?: RegionKey | undefined
  weaponType: WeaponTypeKey
  lvlCurves: {
    key: 'hp' | 'atk' | 'def'
    base: number
    curve: CharacterGrowCurveKey
  }[]
  baseStats?: Partial<Record<MainStatKey, number>>
  rarity: 1 | 2 | 3 | 4 | 5
  ascensionBonus: { [key in StatKey]?: number[] }
  birthday: {
    month?: number
    day?: number
  }
}
export type CharacterDatas = Record<LocationCharacterKey, CharacterDataGen>

export type WeaponProp = {
  type?: StatKey
  base: number
  curve: WeaponGrowCurveKey
}
export type WeaponDataGen = {
  weaponType: WeaponTypeKey
  rarity: 1 | 2 | 3 | 4 | 5
  mainStat: WeaponProp
  subStat?: WeaponProp | undefined
  lvlCurves: { key?: StatKey; base: number; curve: WeaponGrowCurveKey }[]
  refinementBonus: { [key in StatKey]?: number[] }
  ascensionBonus: { [key in StatKey]?: number[] }
}

export type ArtifactDataGen = {
  setNum: number[]
  rarities: number[]
  slots: ArtifactSlotKey[]
}

export type CharacterSkillParams = {
  auto: number[][]
  skill: number[][]
  burst: number[][]
  sprint?: number[][]
  passive?: number[][]
  passive1: number[][]
  passive2: number[][]
  passive3?: number[][]
  lockedPassive?: number[][]
  constellation1: number[]
  constellation2: number[]
  constellation3: number[]
  constellation4: number[]
  constellation5: number[]
  constellation6: number[]
  upgradeableSkills: CharacterSkillKey[]
}
export type SkillParamCharacterKey =
  | NonTravelerCharacterKey
  | 'TravelerAnemoF'
  | 'TravelerAnemoM'
  | 'TravelerDendroF'
  | 'TravelerDendroM'
  | 'TravelerElectroF'
  | 'TravelerElectroM'
  | 'TravelerGeoF'
  | 'TravelerGeoM'
  | 'TravelerHydroF'
  | 'TravelerHydroM'
  | 'TravelerPyroF'
  | 'TravelerPyroM'
  | 'TravelerCryoF'
  | 'TravelerCryoM'
export type SkillParamData = Record<
  SkillParamCharacterKey,
  CharacterSkillParams
>

export type AllStats = {
  readonly char: {
    readonly expCurve: Record<CharacterGrowCurveKey, number[]>
    readonly skillParam: SkillParamData
    readonly data: CharacterDatas
  }
  readonly weapon: {
    readonly expCurve: Record<WeaponGrowCurveKey, number[]>
    readonly data: Record<WeaponKey, WeaponDataGen>
  }
  readonly art: {
    readonly data: Record<ArtifactSetKey, ArtifactDataGen>
    readonly subRoll: {
      [k: string]: { [k: string]: { [value: number]: number[][] } }
    }
    readonly subRollCorrection: {
      [x: string]: Record<string, Record<string, string>>
    }
    readonly main: { [rank: number]: Record<MainStatKey, number[]> }
    readonly sub: { [rarity: number]: Record<SubstatKey, number[]> }
  }
  readonly material: { [x: string]: { type?: MaterialTypeKey | undefined } }
}
