import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'

/**
 * The energy weapons the calculator counts per trigger (a member's "energy weapon triggers"),
 * from their game text: the energy per trigger at R1–R5 (net, for those that cost some first), the
 * effect's cooldown in seconds (triggers per rotation are capped by it), and `team` when the
 * energy goes to each other party member instead of the wielder. Amenoma Kageuchi's trigger is one
 * Succession Seed; The Dockhand's Assistant's and Portable Power Saw's, a use with 3 Symbols.
 * (One weapon per line: the released build leaves out the beta ones.)
 */
const ENERGY_WEAPONS: Partial<
  Record<
    WeaponKey,
    {
      energy: number[]
      cooldown?: number
      team?: true
      /** It triggers on each of the wielder's Bursts (its triggers are its Bursts, not entered) */
      perBurst?: true
    }
  >
> = {
  AmenomaKageuchi: { energy: [6, 7.5, 9, 10.5, 12] },
  KatsuragikiriNagamasa: { energy: [6, 7.5, 9, 10.5, 12], cooldown: 10 },
  KitainCrossSpear: { energy: [6, 7.5, 9, 10.5, 12], cooldown: 10 },
  // (per Energy restore the simulation marks: its module applies its rules)
  JadefallsSplendor: { energy: [4.5, 5, 5.5, 6, 6.5] },
  // (gcsim: 4–6 Energy every 2 s for 6 s after each of the wielder's Bursts, on the field)
  PrototypeAmber: { energy: [12, 13.5, 15, 16.5, 18], perBurst: true },
  EverlastingMoonglow: { energy: [0.6, 0.6, 0.6, 0.6, 0.6], cooldown: 0.1 },
  AngelosHeptades: { energy: [14, 15, 16, 17, 18], cooldown: 14 },
  BeyondTheChrysalis: { energy: [5, 5.5, 6, 6.5, 7], cooldown: 4 },
  BloodsoakedRuins: { energy: [12, 13, 14, 15, 16], cooldown: 14 },
  CranesEchoingCall: { energy: [2.5, 2.75, 3, 3.25, 3.5], cooldown: 0.7 },
  DialoguesOfTheDesertSages: { energy: [8, 10, 12, 14, 16], cooldown: 10 },
  ExaiphanesBlade: { energy: [3, 3, 5, 5, 5], cooldown: 5 },
  FlameForgedInsight: { energy: [12, 15, 18, 21, 24], cooldown: 15 },
  Frostbreath: { energy: [6, 7.5, 9, 10.5, 12], cooldown: 16, team: true },
  LumidouceElegy: { energy: [12, 13, 14, 15, 16], cooldown: 12 },
  NocturnesCurtainCall: { energy: [14, 15, 16, 17, 18], cooldown: 18 },
  PortablePowerSaw: { energy: [6, 7.5, 9, 10.5, 12], cooldown: 15 },
  RightfulReward: { energy: [8, 10, 12, 14, 16], cooldown: 10 },
  Silverdawn: { energy: [10, 10.5, 11, 11.5, 12], cooldown: 18 },
  SongOfTheVigil: { energy: [4, 5, 6, 7, 8], cooldown: 9 },
  TheDockhandsAssistant: { energy: [6, 7.5, 9, 10.5, 12], cooldown: 15 },
  TomeOfTheEternalFlow: { energy: [8, 9, 10, 11, 12], cooldown: 12 },
  WhitelakeFrostfeather: { energy: [4, 4.5, 5, 5.5, 6], cooldown: 3.5 },
  AdeptalMelody: { energy: [2, 2, 2, 2, 2], cooldown: 2 },
  GeoContract: { energy: [14, 15, 16, 17, 18], cooldown: 18 },
}

const energyOf = (key: WeaponKey | undefined, refinement = 1) => {
  const weapon = key && ENERGY_WEAPONS[key]
  if (!weapon) return 0
  return weapon.energy[Math.min(5, Math.max(1, Math.round(refinement))) - 1]
}

export const energyWeaponCooldown = (key: WeaponKey) =>
  ENERGY_WEAPONS[key]?.cooldown

/** A weapon whose energy the calculator counts per trigger */
export const isCalcEnergyWeapon = (key: WeaponKey | undefined) =>
  !!key && !!ENERGY_WEAPONS[key]

/** The energy a trigger gives its wielder (0 for a weapon whose energy goes to the others) */
export function energyWeaponFlat(
  key: WeaponKey | undefined,
  refinement = 1
): number {
  return key && ENERGY_WEAPONS[key]?.team ? 0 : energyOf(key, refinement)
}

/** The energy a trigger gives each other party member (Frostbreath) */
export const energyWeaponTeam = (key: WeaponKey | undefined, refinement = 1) =>
  key && ENERGY_WEAPONS[key]?.team ? energyOf(key, refinement) : 0

/** A weapon that triggers on each of its wielder's Bursts (Prototype Amber): no triggers to enter */
export const energyWeaponPerBurst = (key: WeaponKey | undefined) =>
  !!key && !!ENERGY_WEAPONS[key]?.perBurst

/** Triggers per rotation, at most as many as the weapon's cooldown allows */
export const energyWeaponTriggers = (
  key: WeaponKey | undefined,
  triggers: number,
  rotationTime: number
) => {
  const cooldown = key ? ENERGY_WEAPONS[key]?.cooldown : undefined
  return cooldown ? Math.min(triggers, rotationTime / cooldown) : triggers
}

export const isFavonius = (key: WeaponKey | undefined) =>
  !!key?.startsWith('Favonius')

/** A Favonius weapon triggers at most once per 12/10.5/9/7.5/6 s (R1–R5). */
export const favoniusCooldown = (refinement = 1) =>
  13.5 - 1.5 * Math.min(5, Math.max(1, Math.round(refinement)))

/** A Favonius weapon's chance on a CRIT hit: 60/70/80/90/100% (R1–R5) */
export const favoniusChance = (refinement = 1) =>
  0.5 + 0.1 * Math.min(5, Math.max(1, Math.round(refinement)))

/** Whether the weapon's second stat is Energy Recharge */
export const hasEnergyRecharge = (key: WeaponKey) =>
  getWeaponStat(key)?.subStat?.type === 'enerRech_'
