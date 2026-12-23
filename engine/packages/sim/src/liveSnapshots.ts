import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'

/**
 * What an attack that snapshotted its user's stats still takes as it hits: gcsim's attack modifiers
 * (the game's `ModifyDamageMixin`s). A bonus to one kind of attack is always one (`MOVE_BONUS`);
 * these give a stat that snapshotted buffs give too.
 */
const LIVE_STATES: Partial<Record<InputPremodKey, readonly string[]>> = {
  critRate_: [
    'resonance.ShatteringIce',
    'BlizzardStrayer.state',
    'DisenchantmentInDeepShadow.state',
    'Mona.Omen',
  ],
  critDMG_: ['Mona.Omen', 'Venti.c6'],
  hydro_dmg_: ['Sigewinne.a1BedRest'],
  all_dmg_: [
    'Lavawalker.state',
    'Thundersoother.state',
    'Furina.burstFanfare',
    'Yelan.a4Stacks',
    'Yelan.c2A4Stacks',
    'Mona.Omen',
    'Venti.hexSwirlRecipient',
    'Iansan.c6Extreme',
    'Citlali.c6NsConsumed',
    'Ganyu.C4',
    'Emilie.a4Burning',
    'Lyney.a4AffectedByPyro',
    'Xilonen.sourceActive',
    'Mavuika.a4TimeSinceBurst',
    'Mavuika.a4Spirit',
    'TravelerPyro.c1SkillActive',
    'TravelerPyro.c1Ns',
    'StarcallersWatch.shield',
    'AngelosHeptades.shield',
    'AlleyHunter.OppidanAmbush',
    'AquaSimulacra.passive',
    'FadingTwilight.state',
    'ToukabouShigure.passive',
    'LumidouceElegy.stacks',
    'Absolution.bondStacks',
  ],
}

/** Of those, the active member's alone: whoever that is as the attack hits, not at its cast */
const ACTIVE_ONLY: readonly string[] = [
  'Yelan.a4Stacks',
  'Yelan.c2A4Stacks',
  'Mavuika.a4TimeSinceBurst',
  'Mavuika.a4Spirit',
  'TravelerPyro.c1SkillActive',
  'TravelerPyro.c1Ns',
  'StarcallersWatch.shield',
  'AngelosHeptades.shield',
]

const MOVE_BONUS: readonly InputPremodKey[] = [
  'normal_dmg_',
  'charged_dmg_',
  'plunging_dmg_',
  'skill_dmg_',
  'burst_dmg_',
]
/**
 * Whether an attack with a snapshot takes a stat as it hits all the same: a bonus to one kind of
 * attack, and the Elemental Mastery of Aggravate and Spread
 */
export const isTakenLive = (stat: InputPremodKey, reaction?: string) =>
  MOVE_BONUS.includes(stat) ||
  (stat === 'eleMas' && (reaction === 'aggravate' || reaction === 'spread'))

/** The buffs among `refs` a snapshotted stat takes at the hit, and which are the active member's */
export function liveSnapshotRefs(refs: readonly { path: string[] }[]) {
  const names = refs.map((ref) => ref.path.join('.'))
  const at = new Map<InputPremodKey, { index: number; activeOnly: boolean }[]>()
  return (stat: InputPremodKey) => {
    let found = at.get(stat)
    if (!found) {
      const live = LIVE_STATES[stat]
      found = live
        ? names.flatMap((name, index) =>
            live.includes(name)
              ? { index, activeOnly: ACTIVE_ONLY.includes(name) }
              : []
          )
        : []
      at.set(stat, found)
    }
    return found
  }
}
