import type { BuffRef } from '@genshin-optimizer/engine/team'
import type { ReactNode } from 'react'
import { createContext } from 'react'

export interface SheetSwitches {
  stateOf: (ref: BuffRef) => {
    /** '' = off */
    value: string
    /** Who has it, where it is not the same for everyone the switch is for */
    differs?: ReactNode
  }
  set: (ref: BuffRef, value: string) => void
}

/** Sets the states of the sheets' conditions where they are shown (undefined: they are only told) */
export const SheetSwitchesContext = createContext<SheetSwitches | undefined>(
  undefined
)
