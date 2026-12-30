import type { z } from 'zod'

/** A tool as an agent sees it: no engine in here, so a list of them costs nothing to load */
export interface AgentToolDef<
  Name extends string = string,
  Input extends z.ZodObject = z.ZodObject,
> {
  name: Name
  title: string
  description: string
  input: Input
  /** It calculates for seconds, sometimes a minute: progress is worth showing */
  isHeavy?: boolean
  /** It changes what the player has loaded or saved (absent: it only reads) */
  changesData?: boolean
  /** It asks a service on the internet (absent: everything stays on this device) */
  isOnline?: boolean
}

/** What a tool answers: `data` for programs, `text` the same for a reader, short */
export interface AgentAnswer {
  data: Record<string, unknown>
  text: string
  /** The team it is about, opened in Stellar Optimizer (long: a host shortens it for its agents) */
  link?: string
}

export interface AgentProgress {
  /** 0 to 1; never goes back */
  progress: number
  message: string
}

/** Something the caller can put right: said to the agent as it is */
export class AgentError extends Error {
  override name = 'AgentError'
}
