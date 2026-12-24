import type { TeamOpt } from '@genshin-optimizer/gi/db'

type Lists = Pick<TeamOpt, 'excludedArts' | 'excludedArtsOff'>

/** Excludes artifacts from a team's searches, its list in use again if it was off */
export function excludeArts(teamOpt: Lists, ids: readonly string[]) {
  teamOpt.excludedArts = [...new Set([...teamOpt.excludedArts, ...ids])]
  delete teamOpt.excludedArtsOff
}

/** Undoes `excludeArts`: the list, and whether it is in use, as `before` */
export function restoreExcludedArts(
  teamOpt: Lists,
  { excludedArts, excludedArtsOff }: Lists
) {
  teamOpt.excludedArts = excludedArts
  if (excludedArtsOff) teamOpt.excludedArtsOff = true
  else delete teamOpt.excludedArtsOff
}
