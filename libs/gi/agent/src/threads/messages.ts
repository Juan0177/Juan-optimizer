import type { AgentAnswer, AgentProgress } from '../catalog'
import { agentTools } from '../catalog'

/** The player's data, as a database's storage keeps it */
export type PlayerData = Record<string, string>

/** Whether a tool changes what is loaded: the other threads are then told */
export const changesData = (name: string) =>
  Object.values(agentTools).some(
    (tool) => tool.name === name && 'changesData' in tool && tool.changesData
  )

/** To an engine thread, one at a time */
export interface EngineCall {
  name: string
  input: unknown
  /** The player's data, where it is not what this thread has */
  playerData?: PlayerData
}

/** From an engine thread: how far it is, then an answer or an error */
export type EngineReply =
  | { type: 'progress'; progress: AgentProgress }
  | { type: 'answer'; answer: AgentAnswer; playerData?: PlayerData }
  | { type: 'error'; message: string; isCallersFault: boolean }
