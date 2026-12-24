import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { templatesForTeam } from '@genshin-optimizer/engine/sim'
import {
  assumeRotation,
  parseFrameData,
  parseTiming,
  playedRotation,
  simulateWrittenAsync,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { i18n } from 'i18next'
import { memberNamesOf } from './memberNames'
import { simTeamFor } from './rotationReplay'
import type { Database } from './rotationStore'
import {
  frameDataKey,
  kqmRotationId,
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from './rotationStore'
import { fitsTeam, starterRotation, templateText } from './rotationText'
import type { AssumedFrom } from './useAssumedRotation'

/** What a team without a rotation is likely to play, the likeliest first */
function likelyRotations(
  database: Database,
  teamId: string,
  names: RotationMember[]
): { from: AssumedFrom; text: string; opener: string; timing: string }[] {
  const kqmId = kqmRotationId(teamId)
  const kqm = writtenRotationOf(database, kqmId)
  const templates = templatesForTeam(names.map((n) => n.characterKey))
  const template = templates.find(({ members }) =>
    members.every((key) => names.some((n) => n.characterKey === key))
  )
  const standard = {
    from: 'standard' as const,
    text: template
      ? templateText(template.text, names)
      : starterRotation(names, templates[0]?.characterKey),
    opener: template?.opener ? templateText(template.opener, names) : '',
    timing: '',
  }
  return kqm.text.trim() &&
    readStored(database, manualAttacksKey(kqmId)) !== '1' &&
    fitsTeam(kqm.text, names)
    ? [{ from: 'kqm', ...kqm }, standard]
    : [standard]
}

/** (enough for what most of a member's hits have, with a kit that has random effects) */
const SAMPLES = 8

/**
 * Plays the rotation a team without one is taken to have, with its members' own gear, for its
 * members' pages (`assumeRotation`). Where it is from; undefined when none can be played.
 */
export async function playAssumedRotation(
  database: Database,
  teamId: string,
  { i18n, gender }: { i18n: i18n; gender: GenderKey },
  cancelled: () => boolean
): Promise<AssumedFrom | undefined> {
  const members = teamOptMembers(database, teamId)
  const names = memberNamesOf(members, i18n, gender)
  const team = simTeamFor(members, database)
  for (const { from, timing, ...written } of likelyRotations(
    database,
    teamId,
    names
  )) {
    const result = await simulateWrittenAsync(
      {
        ...written,
        timing: parseTiming(timing || null),
        frameData: parseFrameData(readStored(database, frameDataKey)),
        team,
        names,
        members,
        database,
        teamId,
        gender,
        openerWarning: (warning) => warning,
        samples: SAMPLES,
      },
      cancelled
    ).catch(() => undefined)
    if (cancelled()) return undefined
    const rotation =
      result &&
      playedRotation(
        result,
        members.map((m) => m.characterKey)
      )
    if (!rotation || !Object.values(rotation.attacks).some((a) => a?.length))
      continue
    assumeRotation(database, teamId, rotation)
    return from
  }
  assumeRotation(database, teamId, undefined)
  return undefined
}
