import type { AgentAnswer, AgentToolDef } from '../catalog'
import { AgentError, teamInput } from '../catalog'

const KEPT = 100

type Given = Record<string, unknown>

/** A team as it was asked for: what builds it was completed with stays open for another tool */
function askedFor({ input }: AgentToolDef, given: Given, team: Given) {
  // (where nothing is completed, what was found is the answer: the player's own artifacts)
  if (!('fill' in input.shape)) return team
  const said = Object.entries(given).filter(([key]) => key in teamInput.shape)
  const { rotation, opener } = team
  return {
    ...Object.fromEntries(said),
    rotation,
    ...(opener ? { opener } : {}),
  }
}

/**
 * The answers about a team, by a short name ("team-3") an agent can say it by: a link is too long to
 * copy
 */
export function createAnsweredTeams() {
  const answers = new Map<
    string,
    { answer: AgentAnswer; asked?: Given; played?: Given }
  >()
  let count = 0
  const get = (name: string) => {
    const kept = answers.get(name.trim().toLowerCase())
    if (kept) return kept
    throw new AgentError(
      `There is no "${name}" here. ${answers.size ? `There are: ${[...answers.keys()].join(', ')}.` : 'Simulate a team first.'}`
    )
  }
  return {
    /** `input`: what the tool was called with, the team in it */
    add(answer: AgentAnswer, tool: AgentToolDef, input: unknown) {
      const name = `team-${++count}`
      const team = answer.data['team'] as Given | undefined
      answers.set(name, {
        answer,
        ...(team && {
          asked: askedFor(tool, (input ?? {}) as Given, team),
          played: team,
        }),
      })
      if (answers.size > KEPT) answers.delete(answers.keys().next().value!)
      return name
    },
    /** An answer; an `AgentError` where there is none of this name */
    get: (name: string) => get(name).answer,
    /** What a tool is to be called with for what an agent gave it: a team in place of its name */
    inputOf({ options, takesBuilds }: AgentToolDef, given: unknown) {
      if (!options) return given
      const { team: name, ...own } = (given ?? {}) as Given
      if (typeof name !== 'string')
        throw new AgentError(
          '"team" is missing: the name in the answer of simulate_team, e.g. "team-3".'
        )
      const { asked, played } = get(name)
      const team = takesBuilds ? played : asked
      if (!team) throw new AgentError(`"${name}" can't be used for this.`)
      return { ...team, ...own }
    },
  }
}

export type AnsweredTeams = ReturnType<typeof createAnsweredTeams>
