import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { AgentHost } from '../context'
import { createAgent } from '../createAgent'
import { englishText } from './englishText'

/** The tools with nothing loaded, as a server has them */
export function testAgent(over: Partial<AgentHost> = {}) {
  const host: AgentHost = {
    database: new ArtCharDatabase(1, new SandboxStorage()),
    text: englishText,
    siteUrl: 'https://stellaroptimizer.com',
    ...over,
  }
  return { host, agent: createAgent(host) }
}

export const named = (...names: string[]) =>
  names.map((character) => ({ character }))
