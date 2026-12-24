// juanlab: find the best teams, a character's name, the Traveler's with the element
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { Box } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { TFunction } from 'i18next'
import { memberName } from '../ui'

const BETWEEN = ' · '

/** As `memberName`, but the Travelers are told apart: Lumine · Geo */
export function characterName(
  t: TFunction,
  characterKey: CharacterKey,
  gender: GenderKey
): string {
  const name = memberName(t, characterKey, gender)
  if (!characterKey.startsWith('Traveler')) return name
  // (the game's names: Lumine (Geo))
  const element = String(t(`charNames_gen:${characterKey}${gender}`, '')).match(
    /[(（](.+)[)）]$/
  )?.[1]
  return element ? name + BETWEEN + element : name
}

/** A Traveler's name and element apart; the others' has no element */
export function nameParts(
  characterKey: CharacterKey,
  name: string
): { name: string; element?: string } {
  const [first, element] = name.split(BETWEEN)
  return characterKey.startsWith('Traveler') && element
    ? { name: first!, element }
    : { name }
}

/** A name on one line: what is cut off is the name, never a Traveler's element, an icon when narrow */
export function OneLineName({
  characterKey,
  name: full,
}: {
  characterKey: CharacterKey
  name: string
}) {
  const { name, element } = nameParts(characterKey, full)
  return (
    <Box
      component="span"
      title={full}
      sx={{
        display: 'flex',
        justifyContent: 'inherit',
        alignItems: 'center',
        minWidth: 0,
        whiteSpace: 'pre',
      }}
    >
      <Box
        component="span"
        sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        {name}
      </Box>
      {element && (
        <>
          {/* (its text stays for screen readers) */}
          <Box
            component="span"
            sx={(theme) => ({
              flexShrink: 0,
              [theme.breakpoints.down('md')]: visuallyHidden,
            })}
          >
            {BETWEEN + element}
          </Box>
          <Box
            component="span"
            aria-hidden
            data-testid="element-icon"
            sx={{
              display: { xs: 'inline-flex', md: 'none' },
              flexShrink: 0,
              ml: 0.375,
              fontSize: 14,
            }}
          >
            <ElementIcon
              ele={getCharEle(characterKey)}
              iconProps={{ fontSize: 'inherit' }}
            />
          </Box>
        </>
      )}
    </Box>
  )
}
