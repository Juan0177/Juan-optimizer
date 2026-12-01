import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimGear } from './types'

/**
 * Members whose kits need the team's stats while the rotation plays (`calculate`): HP drains and
 * heals (Furina, Dahlia, Vodyanitsa, Wriothesley's Revelation and A1, Hydro Traveler's Suffusion,
 * Hu Tao, Gaming, Kuki, Lyney's Prop Arrows down to 60% and his Marechaussee stacks), teammates'
 * damage (Lohen), stat thresholds (Chongyun) and expected crits
 * (Xinyan, Dehya), heal chances (Noelle), Max HP (Kirara C1) and talent-scaled ATK SPD (Mika).
 */
export const ROTATION_CALCULATION_MEMBERS: readonly CharacterKey[] = [
  'Furina',
  'Lohen',
  'Vodyanitsa',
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
]

/** Weapons whose effects need the calculation (Finale of the Deep's Bond: Max HP, heals) */
const ROTATION_CALCULATION_WEAPONS: readonly string[] = ['FinaleOfTheDeep']

export const needsRotationCalculation = (
  members: readonly CharacterKey[],
  gear?: Partial<Record<CharacterKey, SimGear>>
) =>
  members.some(
    (m) =>
      ROTATION_CALCULATION_MEMBERS.includes(m) ||
      ROTATION_CALCULATION_WEAPONS.includes(gear?.[m]?.weapon ?? '')
  )
