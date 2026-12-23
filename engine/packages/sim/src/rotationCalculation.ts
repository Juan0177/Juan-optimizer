import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimGear } from './types'

/**
 * Members whose kits need the team's stats while the rotation plays (`calculate`): their HP drains
 * read back (Furina, Dahlia, Wriothesley, Hydro Traveler, Hu Tao, Gaming, Kuki, Lyney,
 * Neuvillette), heals turned into or clearing Bond of Life (Clorinde, Sigewinne), teammates' damage
 * (Lohen), stat thresholds (Chongyun) and expected crits (Xinyan, Dehya), heal chances (Noelle),
 * Max HP (Kirara C1) and talent-scaled ATK SPD (Mika)
 */
export const ROTATION_CALCULATION_MEMBERS: readonly CharacterKey[] = [
  'Furina',
  'Lohen',
  'Chongyun',
  'Dahlia',
  'Wriothesley',
  'TravelerHydro',
  'HuTao',
  'Gaming',
  'KukiShinobu',
  'Xinyan',
  'Dehya',
  'Noelle',
  'Kirara',
  'Mika',
  'Lyney',
  'Neuvillette',
  'Clorinde',
  'Sigewinne',
]

/** Members who drain HP only others read (Xiao's Burst, Lynette's Skill) */
const HP_DRAINING_MEMBERS: readonly CharacterKey[] = ['Xiao', 'Lynette']

/**
 * Members whose kits only read HP (heals that pick by it, HP thresholds, heal immunity). With no
 * incoming damage HP stays full unless a member drains it or a starting HP is set, and untracked HP
 * reads as full: so these need the team's stats only then.
 */
const HP_READING_MEMBERS: readonly CharacterKey[] = [
  'Bennett',
  'Baizhu',
  'Diona',
  'SangonomiyaKokomi',
  'Jahoda',
  'Sayu',
  'Yaoyao',
  'YumemizukiMizuki',
  'Kaeya',
  'Arlecchino',
  'Vodyanitsa',
]

/** Weapons that make or clear Bond of Life or count heal amounts: they need the team's stats */
const ROTATION_CALCULATION_WEAPONS: readonly string[] = [
  'FinaleOfTheDeep',
  'Absolution',
  'CrimsonMoonsSemblance',
  'FlowingPurity',
  'SilvershowerHeartstrings',
]

/** 4-piece sets that read Bond of Life or count heal amounts */
const ROTATION_CALCULATION_SETS: readonly string[] = [
  'FragmentOfHarmonicWhimsy',
  'SongOfDaysPast',
]

/**
 * Ocean-Hued Clam counts its wearer's heals; Prototype Amber's are shares of each member's Max HP,
 * which only the team's stats give
 */
const clamCountsAmber = (gear: SimGear | undefined) =>
  gear?.weapon === 'PrototypeAmber' && (gear.sets?.['OceanHuedClam'] ?? 0) >= 4

/** Weapons that only read HP or its changes (as `HP_READING_MEMBERS`) */
const HP_READING_WEAPONS: readonly string[] = [
  'StaffOfHoma',
  'FerrousShadow',
  'HarbingerOfDawn',
  'CashflowSupervision',
  'TomeOfTheEternalFlow',
  'SplendorOfTranquilWaters',
]

/** 4-piece sets that only read HP or its changes */
const HP_READING_SETS: readonly string[] = [
  'Berserker',
  'MarechausseeHunter',
  'VermillionHereafter',
]

/** Worn: the weapon held, a set's 4 pieces; `candidates`: KQM's candidates count as worn too */
const wears = (
  gear: SimGear | undefined,
  weapons: readonly string[],
  sets: readonly string[],
  candidates: boolean
) =>
  !!gear &&
  ([gear.weapon, ...((candidates && gear.candidates?.weapons) || [])].some(
    (w) => !!w && weapons.includes(w)
  ) ||
    sets.some(
      (set) =>
        (gear.sets?.[set] ?? 0) >= 4 ||
        (candidates && !!gear.candidates?.sets?.includes(set))
    ))

/**
 * `startHp`: members' HP at the start as shares of Max HP (a share under 1 can be read; one kept for
 * a character no longer in the team is not)
 */
export const needsRotationCalculation = (
  members: readonly CharacterKey[],
  gear?: Partial<Record<CharacterKey, SimGear>>,
  startHp?: Partial<Record<CharacterKey, number>>
) => {
  const hpCanFall = members.some(
    (m) => HP_DRAINING_MEMBERS.includes(m) || (startHp?.[m] ?? 1) < 1
  )
  return members.some(
    (m) =>
      ROTATION_CALCULATION_MEMBERS.includes(m) ||
      // (a candidate's Bond and heals are its own, not the core's: only what is worn)
      wears(
        gear?.[m],
        ROTATION_CALCULATION_WEAPONS,
        ROTATION_CALCULATION_SETS,
        false
      ) ||
      clamCountsAmber(gear?.[m]) ||
      (hpCanFall &&
        (HP_READING_MEMBERS.includes(m) ||
          wears(gear?.[m], HP_READING_WEAPONS, HP_READING_SETS, true)))
  )
}

/**
 * Kits whose rotation simulation reads a talent's level (`total.<talent>Index`), which C3 and C5
 * raise: Mika's Soulwind ATK SPD, Clorinde's Bond of Life, Raiden's Resolve, Durin's Energy…
 */
export const TALENT_LEVEL_KITS: ReadonlySet<CharacterKey> =
  new Set<CharacterKey>([
    'Chongyun',
    'Clorinde',
    'Diona',
    'Dori',
    'Durin',
    'Lohen',
    'Mika',
    'Noelle',
    'Qingping',
    'RaidenShogun',
    'TravelerElectro',
    'Xiao',
  ])
