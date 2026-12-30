import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { AgentProgress } from './catalog/types'
import type { AgentNames } from './names'

/** Where the tools run: a server on the player's computer, or the site in their browser */
export interface AgentHost {
  /**
   * The player's characters, weapons and artifacts (empty until something is loaded), and their
   * Traveler's gender
   */
  database: ArtCharDatabase
  /** A namespace of the game's texts, in English ("charNames_gen") */
  text: (namespace: string) => Promise<unknown>
  /** Where links to teams lead */
  siteUrl: string
  /** What to do while nothing of the player's is here (default: load it with `load_inventory`) */
  howToLoad?: string
  /** Reads a text file the player named (absent: this host has no files) */
  readFile?: (path: string) => Promise<string>
}

/** What a tool works with during a call */
export interface AgentCall {
  host: AgentHost
  names: AgentNames
  report: (progress: AgentProgress) => void
  isCancelled: () => boolean
  /** What the player knows the asking app by ("Claude Code"), where it is known */
  agentName?: string
}
