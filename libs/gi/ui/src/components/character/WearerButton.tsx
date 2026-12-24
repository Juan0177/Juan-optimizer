import { characterAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey, LocationKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import BusinessCenterRoundedIcon from '@mui/icons-material/BusinessCenterRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import { Box } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocationAutocomplete } from './LocationAutocomplete'
import { CharacterName } from './Trans'

/**
 * Who wears a piece, in the foot of its card. With `setLocation` a click turns it into the search of
 * all characters (made only then: a list has hundreds of these)
 */
export function WearerButton({
  location,
  setLocation,
  filter,
  required = false,
}: {
  location: LocationKey
  setLocation?: (location: LocationKey) => void
  /** Who can wear it */
  filter?: (key: CharacterKey) => boolean
  /** It cannot be taken off, only given to someone else (a weapon) */
  required?: boolean
}) {
  const { t } = useTranslation('ui')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [picking, setPicking] = useState(false)
  if (picking && setLocation)
    return (
      <Box sx={{ flex: 1, minWidth: 0, mr: 0.5 }}>
        <LocationAutocomplete
          location={location}
          setLocation={setLocation}
          filter={filter}
          autoCompleteProps={{
            open: true,
            onClose: () => setPicking(false),
            ...(required && {
              disableClearable: true,
              getOptionDisabled: ({ key }) => !key,
            }),
          }}
          textFieldProps={{ autoFocus: true, sx: compactFieldSx }}
        />
      </Box>
    )
  const characterKey =
    location && database.chars.LocationToCharacterKey(location)
  const content = (
    <>
      {characterKey ? (
        <img
          src={characterAsset(characterKey, 'iconSide', gender)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      ) : (
        <span className="g-none">
          <BusinessCenterRoundedIcon />
        </span>
      )}
      <span>
        {characterKey ? (
          <CharacterName characterKey={characterKey} gender={gender} />
        ) : (
          t('inventory')
        )}
      </span>
      {setLocation && <ExpandMoreRoundedIcon />}
    </>
  )
  return setLocation ? (
    <button
      type="button"
      className="g-who"
      data-nobody={!characterKey || undefined}
      aria-haspopup="listbox"
      title={t('changeWearer', 'Equip on…')}
      onClick={() => setPicking(true)}
    >
      {content}
    </button>
  ) : (
    <span className="g-who" data-nobody={!characterKey || undefined}>
      {content}
    </span>
  )
}

const compactFieldSx = {
  '& .MuiInputBase-root.MuiInputBase-sizeSmall': {
    height: 32,
    py: 0,
    fontSize: 13,
  },
} as const
