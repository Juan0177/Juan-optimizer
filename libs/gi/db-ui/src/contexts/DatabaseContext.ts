import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { createContext } from 'react'
export type DatabaseContextObj = {
  databases: ArtCharDatabase[]
  setDatabase: (index: number, db: ArtCharDatabase) => void
  database: ArtCharDatabase
  /** The player's own, where `database` is a copy to try things on (a shared team's) */
  own?: DatabaseContextObj
}
export const DatabaseContext = createContext({} as DatabaseContextObj)
