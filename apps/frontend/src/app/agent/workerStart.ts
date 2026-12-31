/** Stands for a namespace's name in `textUrl` */
export const NAMESPACE = ':ns'

/** The first message to an engine's worker: what it cannot know by itself */
export interface AgentWorkerStart {
  siteUrl: string
  /** Where a namespace of the game's texts is, in English */
  textUrl: string
}
