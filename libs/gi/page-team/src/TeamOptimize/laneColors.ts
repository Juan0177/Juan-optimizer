import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { Theme } from '@mui/material/styles'
import { createContext, useContext } from 'react'

/** A member's lane colour: its element's, from the theme */
export const laneColor = (theme: Theme, characterKey: CharacterKey) => {
  const ele = getCharEle(characterKey)
  const palette = (
    theme.palette as unknown as Record<string, { main: string }>
  )[ele]
  return palette?.main ?? theme.palette.primary.main
}

/** How a timeline colours each member: by element, or (the Arrangement) each member its own shade */
export const LaneColorContext =
  createContext<(theme: Theme, characterKey: CharacterKey) => string>(laneColor)

export const useLaneColor = () => useContext(LaneColorContext)
