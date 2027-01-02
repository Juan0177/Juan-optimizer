import type { KqmCardData } from '@genshin-optimizer/gi/share-picture'
import type { z } from 'zod'

/** A tool as an agent sees it: no engine in here, so a list of them costs nothing to load */
export interface AgentToolDef<
  Name extends string = string,
  Input extends z.ZodObject = z.ZodObject,
> {
  name: Name
  title: string
  description: string
  /** What the description ends with where the player's data has to be loaded first */
  needs?: string
  input: Input
  /**
   * For a tool that goes on from a team answered before: what an agent gives beside the team's name,
   * which its host replaces by the team (`AnsweredTeams.inputOf`). `input` has all of it.
   */
  options?: z.ZodObject
  /** …which it takes with the builds it was played with (absent: with only what was asked for) */
  takesBuilds?: boolean
  /** It calculates for seconds, sometimes a minute: progress is worth showing */
  isHeavy?: boolean
  /** It shares its work between threads of its own: one such call runs at a time */
  sharesWork?: boolean
  /** It changes what the player has loaded or saved (absent: it only reads) */
  changesData?: boolean
  /** It reads the player's saved teams (absent: at most their characters and gear) */
  readsTeams?: boolean
  /** It asks a service on the internet (absent: everything stays on this device) */
  isOnline?: boolean
}

/** Which of the player's pieces each member is to wear, by their ids in the player's database */
export type AgentGear = Record<
  string,
  { artifacts: Partial<Record<string, string>>; weapon?: string }
>

/** A team as the site's share pictures show it, and the number it is compared by */
export interface AgentPicture {
  card: KqmCardData
  dps: number
}

/** A team's numbers as the KQM tab counts them: over fewer random hits than a played team */
export interface KqmFigures {
  dps: number
  rotationSeconds: number
  damagePerRotation: number
  members: { dps: number; damagePerRotation: number; sharePercent: number }[]
}

/** What a tool answers: `data` for programs, `text` the same for a reader, short */
export interface AgentAnswer {
  data: Record<string, unknown>
  text: string
  /** The team it is about, opened in Stellar Optimizer (long: a host shortens it for its agents) */
  link?: string
  /** What was found for the members to wear: for a host that can put it on them */
  gear?: AgentGear
  /** The same team as a picture shows it: for a host that can draw one */
  picture?: AgentPicture
  /** What the KQM tab shows for it, where its builds are all from there: for the site's own pages */
  kqm?: KqmFigures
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
