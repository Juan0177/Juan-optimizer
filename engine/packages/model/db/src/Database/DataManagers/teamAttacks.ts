import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptBuffRef } from './TeamOpt'

/**
 * `teamOpt` with only the members' attack lists and timed buffs, Team optimize's and the KQM tab's
 * (the same object when it has no others): every reader of them walks the lists, so a member who
 * left the team still counted (its Stellar hits in the rules, its infusion on the team pictures)
 */
export function membersAttacksOnly(
  teamOpt: TeamOpt,
  members: readonly CharacterKey[]
): TeamOpt {
  const only = (attacks: TeamOpt['attacks'] | undefined) =>
    !attacks ||
    Object.keys(attacks).every((key) => members.includes(key as CharacterKey))
      ? attacks
      : Object.fromEntries(
          Object.entries(attacks).filter(([key]) =>
            members.includes(key as CharacterKey)
          )
        )
  const attacks = only(teamOpt.attacks)!
  const kqmAttacks = only(teamOpt.kqm?.attacks)
  const inTeam = ({ owner }: TeamOptBuffRef) =>
    owner === 'team' || members.includes(owner)
  const { rotationBuffs } = teamOpt
  const buffs = rotationBuffs?.every(inTeam)
    ? rotationBuffs
    : rotationBuffs?.filter(inTeam)
  if (
    attacks === teamOpt.attacks &&
    kqmAttacks === teamOpt.kqm?.attacks &&
    buffs === rotationBuffs
  )
    return teamOpt
  return {
    ...teamOpt,
    attacks,
    ...(buffs ? { rotationBuffs: buffs } : {}),
    ...(teamOpt.kqm ? { kqm: { ...teamOpt.kqm, attacks: kqmAttacks } } : {}),
  }
}

type Attacks = Partial<Pick<TeamOpt, 'attacks' | 'onField'>>

/**
 * Who is on the field for the attacks entered by hand that do not say so: the member chosen, else
 * the team's first. Undefined when they all do, as a written rotation's
 */
export function onFieldByHand(
  { attacks, onField }: Attacks,
  members: readonly CharacterKey[]
): CharacterKey | undefined {
  if (!members.some((key) => attacks?.[key]?.some((a) => !a.onField)))
    return undefined
  return onField && members.includes(onField) ? onField : members[0]
}

/**
 * `teamOpt` once the members changed places, from `before` to `now`: whoever was on the field for
 * attacks entered by hand still is, on either tab (the same object when that says nothing new)
 */
export function keepOnField(
  teamOpt: TeamOpt,
  before: readonly CharacterKey[],
  now: readonly CharacterKey[]
): TeamOpt {
  const keep = <T extends Attacks>(settings: T): T => {
    const onField = onFieldByHand(settings, before)
    if (!onField || !now.includes(onField)) return settings
    const { onField: chosen, ...rest } = settings
    // (the first member is on the field without a choice)
    if (onField === now[0]) return chosen ? (rest as T) : settings
    return onField === chosen ? settings : { ...settings, onField }
  }
  const kept = keep(teamOpt)
  const kqm = kept.kqm && keep(kept.kqm)
  return kqm === kept.kqm ? kept : { ...kept, kqm }
}
