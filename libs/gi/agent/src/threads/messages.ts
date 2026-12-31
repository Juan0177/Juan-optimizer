import type { AgentAnswer, AgentProgress, AgentToolDef } from '../catalog'
import { agentTools } from '../catalog'

/** The player's data, as a database's storage keeps it */
export type PlayerData = Record<string, string>

const toolOf = (name: string): AgentToolDef | undefined =>
  Object.values<AgentToolDef>(agentTools).find((tool) => tool.name === name)

/** Whether a tool changes what is loaded: the other threads are then told */
export const changesData = (name: string) => !!toolOf(name)?.changesData

/** Whether a tool shares its work between threads of its own */
export const sharesWork = (name: string) => !!toolOf(name)?.sharesWork

/** To an engine thread, one at a time */
export interface EngineCall {
  name: string
  input: unknown
  agentName?: string
  /** The player's data, where it is not what this thread has */
  playerData?: PlayerData
}

/** From an engine thread: how far it is, then an answer or an error */
export type EngineReply =
  | { type: 'progress'; progress: AgentProgress }
  | { type: 'answer'; answer: AgentAnswer; playerData?: PlayerData }
  | {
      type: 'error'
      message: string
      isCallersFault: boolean
      /** Of a fault of the engine: what an `Error` has, which a message does not keep */
      fault?: { name: string; stack: string | undefined }
    }
