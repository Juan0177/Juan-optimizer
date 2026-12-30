import type { GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'

/** What an agent works on: the database shown, and what is the player's in it */
export interface AgentPage {
  database: ArtCharDatabase
  gender: GenderKey
}
