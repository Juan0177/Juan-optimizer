import type { KqmStep } from '@genshin-optimizer/engine/optimizers/kqm'
import type { AgentCall } from './context'
import { withRotation } from './rotations'
import type { StandardBuildsRun } from './standardBuilds'
import { standardBuilds } from './standardBuilds'
import type { AskedTeam, RotationSource, WholeTeam } from './team'
import { filledBuild, isWhole } from './team'

export interface CompletedTeam {
  team: WholeTeam
  /** What was found for the team, not given */
  rotationSource?: RotationSource
  /** The run that found builds, where any was missing */
  run?: StandardBuildsRun
}

/** Teams completed lately: the same question again, or about the same team, is answered at once */
const KEPT = 12
const completed = new Map<string, Promise<CompletedTeam>>()

export const STAGES: Record<KqmStep['stage'], string> = {
  find: 'Finding builds',
  improve: 'Improving the builds',
  rank: 'Comparing weapons and artifact sets',
  check: 'Checking for better builds',
}

/** A team with what it lacks found: a rotation, weapons, artifact sets, main stats, substats */
export function completeTeam(
  asked: AskedTeam,
  call: AgentCall
): Promise<CompletedTeam> {
  const key = JSON.stringify([asked, call.host.database.gender])
  let found = completed.get(key)
  if (!found) {
    found = complete(asked, call)
    completed.set(key, found)
    if (completed.size > KEPT) completed.delete(completed.keys().next().value!)
    found.catch(() => completed.delete(key))
  }
  return found
}

async function complete(
  asked: AskedTeam,
  { names, host, report, isCancelled }: AgentCall
): Promise<CompletedTeam> {
  const options = { gender: host.database.gender, isCancelled }
  if (!asked.rotation) report({ progress: 0, message: 'Choosing a rotation' })
  const { team, source } = await withRotation(asked, names, options)
  const rotationSource = source && { rotationSource: source }
  if (team.members.every(({ build }) => isWhole(build)))
    return { team, ...rotationSource }
  const from = asked.rotation ? 0 : 0.25
  const run = await standardBuilds(team, names, {
    ...options,
    onStep: ({ stage, progress, characterKey }) =>
      report({
        progress: from + (1 - from) * 0.95 * progress,
        message: characterKey
          ? `${STAGES[stage]}: ${names.characterName(characterKey)}`
          : STAGES[stage],
      }),
  })
  if (!run) throw new Error('No builds could be found for this team.')
  return {
    team: {
      ...team,
      members: team.members.map((member) => {
        const found = run.result.builds[member.characterKey]
        return found && !isWhole(member.build)
          ? {
              ...member,
              build: filledBuild(member.build, member.characterKey, found),
            }
          : member
      }),
    },
    ...rotationSource,
    run,
  }
}
