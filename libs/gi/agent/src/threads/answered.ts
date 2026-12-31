import type { AgentAnswer } from '../catalog'

const KEPT = 100

/**
 * The answers about a team, by a short name ("team-3") an agent can say it by: a link is too long to
 * copy
 */
export function createAnsweredTeams() {
  const answers = new Map<string, AgentAnswer>()
  let count = 0
  return {
    add(answer: AgentAnswer) {
      const name = `team-${++count}`
      answers.set(name, answer)
      if (answers.size > KEPT) answers.delete(answers.keys().next().value!)
      return name
    },
    get: (name: string) => answers.get(name.trim().toLowerCase()),
    names: () => [...answers.keys()],
  }
}

export type AnsweredTeams = ReturnType<typeof createAnsweredTeams>
