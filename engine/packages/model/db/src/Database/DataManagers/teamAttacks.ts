import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from './TeamOpt'

/**
 * `teamOpt` with only the members' attack lists, Team optimize's and the KQM tab's (the same object
 * when it has no others): every reader of them walks the lists, so a member who left the team
 * still counted (its Stellar hits in the rules, its infusion on the team pictures)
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
  if (attacks === teamOpt.attacks && kqmAttacks === teamOpt.kqm?.attacks)
    return teamOpt
  return {
    ...teamOpt,
    attacks,
    ...(teamOpt.kqm ? { kqm: { ...teamOpt.kqm, attacks: kqmAttacks } } : {}),
  }
}
