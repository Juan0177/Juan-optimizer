import { fieldFrames } from '@genshin-optimizer/engine/energy'
import type {
  RotationAction,
  RotationMember,
} from '@genshin-optimizer/engine/sim'
import {
  flatActions,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import { simTeamOf, teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

export type FieldTimes = Partial<Record<CharacterKey, number>>

/** Roughly how long an action takes, in hits of a Normal Attack (a third of a second) */
function rough({ kind, count = 1 }: RotationAction) {
  if (kind === 'normal') return count
  if (kind === 'wait') return count * 3
  if (kind === 'charged') return 3
  if (kind === 'plunge') return 2
  return kind === 'skill' || kind === 'burst' ? 1 : 0
}

export const longest = (
  keys: readonly CharacterKey[],
  times: FieldTimes,
  first?: CharacterKey
) =>
  keys.reduce<CharacterKey | undefined>(
    (best, key) =>
      best === undefined || (times[key] ?? 0) > (times[best] ?? 0) ? key : best,
    first
  )

const played = new Map<string, FieldTimes | undefined>()

/**
 * Each member's time on the field without what they wait for there: a support whose Skill isn't
 * ready again yet stands in it for long, and does nothing. The rotation is only played when what
 * its members press doesn't already agree with their `saved` field times. Undefined: those hold.
 */
export function actingTimes(
  database: ArtCharDatabase,
  teamId: string,
  saved: FieldTimes,
  nameOf: (key: CharacterKey) => string
): FieldTimes | undefined {
  const written = database.teams.get(teamId)?.teamOpt?.energyRotation
  const text = written?.slice(0, Math.max(0, written.indexOf('|[')))
  if (!text) return undefined
  const { members, constellations, elements } = simTeamOf(
    teamOptMembers(database, teamId),
    database
  )
  const names: RotationMember[] = members.map((characterKey) => ({
    characterKey,
    name: nameOf(characterKey),
  }))
  const id = JSON.stringify([text, names, constellations, saved])
  if (played.has(id)) return played.get(id)
  const play = () => {
    const rotation = parseRotation(text, names, true)
    if (rotation.skipped || !rotation.steps.length) return undefined
    const pressed: FieldTimes = {}
    for (const { characterKey, action } of flatActions(rotation))
      pressed[characterKey] = (pressed[characterKey] ?? 0) + rough(action)
    if (longest(members, pressed) === longest(members, saved)) return undefined
    const sim = simulateRotation({
      rotation,
      members,
      constellations,
      elements,
      recordMeters: false,
    })
    const times: FieldTimes = Object.fromEntries(fieldFrames(sim, members))
    for (const [label, frames] of Object.entries(sim.stalls ?? {})) {
      const key = members.find((k) => label.startsWith(`${k} `))
      if (key) times[key] = (times[key] ?? 0) - frames
    }
    return times
  }
  let times: FieldTimes | undefined
  try {
    times = play()
  } catch (error) {
    console.error(error)
  }
  played.set(id, times)
  return times
}
