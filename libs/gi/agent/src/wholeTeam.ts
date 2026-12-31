import type { TeamInput } from './catalog/inputs'
import type { CompletedTeam } from './completeTeam'
import { completeTeam } from './completeTeam'
import type { AgentCall } from './context'
import { equippedMember } from './inventory'
import type { AskedTeam } from './team'
import { askedTeam } from './team'

/** A team an agent gave, with all it lacks: one it goes on from (`takesBuilds`) has everything */
export async function wholeTeam(
  input: TeamInput,
  call: AgentCall
): Promise<CompletedTeam & { asked: AskedTeam }> {
  const { names, host } = call
  const asked = askedTeam(input, names, (key) =>
    equippedMember(host, key, names)
  )
  return { asked, ...(await completeTeam(asked, call)) }
}
