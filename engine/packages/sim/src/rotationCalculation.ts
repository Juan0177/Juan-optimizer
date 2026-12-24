import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimContext } from './types'
import { type TeamGear, WornGear } from './wornGear'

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

/** Weapons and 4-piece sets that read a Bond of Life, which heals pay off by the team's stats */
const BOND_GEAR = [
  'Absolution',
  'CrimsonMoonsSemblance',
  'SilvershowerHeartstrings',
  'FragmentOfHarmonicWhimsy#4',
]

/** What needs the team's stats when worn: gear on a Bond of Life, or that counts heal amounts */
const ROTATION_CALCULATION_GEAR = [
  ...BOND_GEAR,
  'FinaleOfTheDeep',
  'FlowingPurity',
  'SongOfDaysPast#4',
]

const wearsAny = (worn: WornGear, member: CharacterKey, items: string[]) =>
  items.some((item) => {
    if (!worn.peek(member, item)) return false
    worn.note(member, item)
    return true
  })

/**
 * Without the team's stats, a play asks for the gear that would have needed them once its member's
 * Bond of Life changes
 */
export const noticeBond = (
  worn: WornGear,
  ctx: SimContext,
  member: CharacterKey
) => {
  if (!ctx.healthTracked) for (const item of BOND_GEAR) worn.note(member, item)
}

/**
 * Ocean-Hued Clam counts its wearer's heals; Prototype Amber's are shares of each member's Max HP,
 * which only the team's stats give
 */
const clamCountsAmber = (worn: WornGear, member: CharacterKey) =>
  worn.peek(member, 'PrototypeAmber') &&
  wearsAny(worn, member, ['OceanHuedClam#4'])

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

/**
 * `startHp`: members' HP at the start as shares of Max HP (a share under 1 can be read; one kept for
 * a character no longer in the team is not)
 */
export const needsRotationCalculation = (
  members: readonly CharacterKey[],
  gear: TeamGear | WornGear = {},
  startHp?: Partial<Record<CharacterKey, number>>
) => {
  const worn = WornGear.of(gear)
  const hpCanFall = members.some(
    (m) => HP_DRAINING_MEMBERS.includes(m) || (startHp?.[m] ?? 1) < 1
  )
  return members.some(
    (m) =>
      ROTATION_CALCULATION_MEMBERS.includes(m) ||
      // (a candidate's Bond and heals are its own, not the core's: only what is worn)
      wearsAny(worn, m, ROTATION_CALCULATION_GEAR) ||
      clamCountsAmber(worn, m) ||
      (hpCanFall &&
        (HP_READING_MEMBERS.includes(m) ||
          HP_READING_WEAPONS.some((w) => worn.holds(m, w)) ||
          HP_READING_SETS.some((set) => worn.opens(m, set))))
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
