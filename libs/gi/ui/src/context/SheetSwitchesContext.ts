import type { BuffRef } from '@genshin-optimizer/engine/team'
import type { ReactNode } from 'react'
import { createContext } from 'react'

export interface SheetSwitches {
  stateOf: (ref: BuffRef) => {
    /** '' = off */
    value: string
    /** Said under it: who has it where it is not the same for everyone, or what follows it */
    note?: ReactNode
  }
  set: (ref: BuffRef, value: string) => void
}

/** Sets the states of the sheets' conditions where they are shown (undefined: they are only told) */
export const SheetSwitchesContext = createContext<SheetSwitches | undefined>(
  undefined
)
