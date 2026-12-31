import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import { withPing, withSwapFrames } from '@genshin-optimizer/engine/sim'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import type { TeamLink, TeamLinkTeam } from '@genshin-optimizer/gi/team-link'
import { createTeamFromLink } from '@genshin-optimizer/gi/team-link'
import type { i18n } from 'i18next'
import { applySavedRotationAsync } from './TeamOptimize/rotationReplay'
import { rotationIdOf, setWrittenRotation } from './TeamOptimize/rotationStore'

/**
 * A link's team imported as a new team (`createTeamFromLink`), its rotation written and played on
 * both tabs (Team optimize with the link's builds, KQM at its constellations). Returns its id.
 */
export async function importTeamFromLink(
  database: ArtCharDatabase,
  team: TeamLinkTeam,
  {
    i18n,
    gender,
    buildName,
    source,
  }: {
    i18n: i18n
    gender: GenderKey
    buildName: string
    source?: TeamLink['source']
  }
): Promise<string> {
  const teamId = createTeamFromLink(database, team, { buildName, source })
  if (!teamId || !team.rotation) return teamId
  const {
    text,
    opener,
    pingMs,
    swapFrames,
    rotations,
    countOpener,
    playerSkill,
  } = team.rotation
  let timing: RotationTimingSettings = { edits: {} }
  if (swapFrames !== undefined) timing = withSwapFrames(timing, swapFrames)
  else if (pingMs !== undefined) timing = withPing(timing, pingMs)
  if (rotations)
    timing = { ...timing, rotations, ...(countOpener ? { countOpener } : {}) }
  if (playerSkill) timing = { ...timing, playerSkill }
  const changed = Object.keys(timing).length > 1
  for (const kqm of [false, true]) {
    setWrittenRotation(database, rotationIdOf(teamId, kqm), {
      text,
      opener,
      timing: changed ? JSON.stringify(timing) : '',
    })
    await nextPaint()
    await applySavedRotationAsync(database, teamId, { kqm, i18n, gender })
  }
  return teamId
}
