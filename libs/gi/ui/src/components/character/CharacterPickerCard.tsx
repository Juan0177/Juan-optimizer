import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
  type GenderKey,
  getCharLevelString,
} from '@genshin-optimizer/gi/consts'
import {
  useCharacter,
  useCharMeta,
  useDatabase,
} from '@genshin-optimizer/gi/db-ui'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import FavoriteIcon from '@mui/icons-material/Favorite'
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder'
import { alpha, Box, ButtonBase, IconButton, Tooltip } from '@mui/material'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { iconAsset } from '../../util/iconAsset'
import { levelText } from '../../util/statName'
import { CharacterCard } from './CharacterCard'
import { pickerNation } from './characterNation'

// Use the familiar part of long names for both the portrait and its position in A–Z.
// Search, tooltips and accessible names always have the full localized name.
const shortNames = new Map([
  ['Kamisato Ayaka', 'Ayaka'],
  ['Kamisato Ayato', 'Ayato'],
  ['Shikanoin Heizou', 'Heizou'],
  ['Arataki Itto', 'Itto'],
  ['Kaedehara Kazuha', 'Kazuha'],
  ['Sangonomiya Kokomi', 'Kokomi'],
  ['Kuki Shinobu', 'Shinobu'],
  ['Yumemizuki Mizuki', 'Mizuki'],
  ['Raiden Shogun', 'Raiden'],
  ['Kujou Sara', 'Sara'],
])

export function pickerName(name: string) {
  return shortNames.get(name) ?? name
}

export const CharacterPickerCard = memo(function CharacterPickerCard({
  characterKey,
  version,
  gender,
  slot,
  current,
  multi,
  full,
  onSelect,
}: {
  characterKey: CharacterKey
  version: string | null
  gender: GenderKey
  slot: number
  current: boolean
  multi: boolean
  full: boolean
  onSelect: (key: CharacterKey) => void
}) {
  const { t } = useTranslation([
    'page_character',
    'charNames_gen',
    'sheet_gen',
    'page_weapon',
    'ui',
  ])
  const database = useDatabase()
  const character = useCharacter(characterKey)
  const { favorite } = useCharMeta(characterKey)
  const name = t(
    `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
  )
  const ele = getCharEle(characterKey)
  const element = t(`sheet_gen:element.${ele}`)
  const traveler = characterKey.startsWith('Traveler')
  const label = traveler ? element : pickerName(name)
  const { rarity, weaponType } = getCharStat(characterKey)
  const region = pickerNation(characterKey)
  const nation = t(`picker.nations.${region}`)
  const weapon = t(`page_weapon:weaponType.${weaponType}`)
  const level =
    character &&
    `${levelText(getCharLevelString(character.level, character.ascension))} C${character.constellation}`
  const selected = slot !== -1
  const disabled = full && !selected
  const details = [
    name,
    element,
    weapon,
    nation,
    t('picker.rarity', { count: rarity }),
    version && `${t('picker.release')} ${version}`,
    level,
    selected && t('teammate', { count: slot + 1 }),
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <Box
      sx={{
        position: 'relative',
        minWidth: 0,
        opacity: disabled ? 0.5 : 1,
        '@media (hover: hover)': {
          '&:not(:hover, :focus-within) .favorite[aria-pressed="false"]': {
            opacity: 0,
            pointerEvents: 'none',
          },
        },
      }}
    >
      <Tooltip
        arrow
        describeChild
        placement="top"
        enterDelay={character ? 850 : 500}
        enterNextDelay={character ? 700 : 350}
        slotProps={{ tooltip: { sx: character ? { p: 0 } : undefined } }}
        title={
          character ? (
            <Box sx={{ width: 300 }}>
              <CharacterCard characterKey={characterKey} />
            </Box>
          ) : (
            <Box sx={{ textAlign: 'center' }}>
              <strong>{name}</strong>
              {region !== 'other' && ` · ${nation}`}
              <Box sx={{ color: 'text.secondary' }}>
                {element} · {weapon} · {rarity}★
              </Box>
            </Box>
          )
        }
      >
        <ButtonBase
          data-character={characterKey}
          aria-label={details}
          aria-pressed={multi ? selected : undefined}
          aria-disabled={disabled || undefined}
          onClick={() => !disabled && onSelect(characterKey)}
          sx={(theme) => ({
            flexDirection: 'column',
            gap: 0.5,
            width: '100%',
            borderRadius: '10px',
            color: selected ? 'warning.light' : 'text.primary',
            cursor: disabled ? 'default' : 'pointer',
            '&:hover .portrait, &:focus-visible .portrait': disabled
              ? {}
              : {
                  outlineColor: giTokens.parchment,
                  backgroundColor: giTokens.panelHover,
                },
            '& .portrait': {
              display: 'flex',
              position: 'relative',
              justifyContent: 'center',
              alignItems: 'end',
              width: 'var(--portrait)',
              height: 'var(--portrait)',
              borderRadius: '11px',
              backgroundColor: giTokens.panelRaised,
              backgroundImage: `linear-gradient(155deg, ${alpha(theme.palette[ele].light, 0.06)}, ${alpha(theme.palette[ele].main, 0.23)})`,
              outline: selected
                ? `2px solid ${current ? giTokens.parchment : theme.palette.warning.main}`
                : `1px solid ${giTokens.hairline}`,
              outlineOffset: selected ? 1 : -1,
              transition: 'background-color .15s, outline-color .15s',
            },
          })}
        >
          <span className="portrait">
            <Box
              component="img"
              loading="lazy"
              draggable={false}
              src={iconAsset(characterKey, gender)}
              alt=""
              sx={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                borderRadius: 'inherit',
              }}
            />
            <Box
              component="span"
              sx={{
                position: 'absolute',
                top: -2,
                left: -3,
                width: 17,
                height: 17,
                backgroundColor: giTokens.panelDark,
                borderRadius: '50%',
                color: `${ele}.light`,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <ElementIcon ele={ele} iconProps={{ sx: { fontSize: 14 } }} />
            </Box>
            {version && (
              <Box
                component="span"
                sx={{
                  position: 'absolute',
                  bottom: -1,
                  left: -2,
                  px: '3px',
                  bgcolor: giTokens.panelDark,
                  color: 'text.primary',
                  borderRadius: '4px',
                  fontSize: 11,
                  fontWeight: 600,
                  lineHeight: '15px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {version}
              </Box>
            )}
            {selected && (
              <Box
                component="span"
                sx={{
                  position: 'absolute',
                  right: -3,
                  bottom: -2,
                  bgcolor: current ? 'primary.main' : 'warning.main',
                  color: giTokens.ink,
                  fontWeight: 700,
                  fontSize: 12,
                  borderRadius: '6px',
                  minWidth: 19,
                  lineHeight: '19px',
                }}
              >
                {slot + 1}
              </Box>
            )}
          </span>
          <Box
            component="span"
            sx={{
              maxWidth: '100%',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
              overflow: 'hidden',
              fontSize: label.length > 9 ? 11 : 12,
              lineHeight: '15px',
              fontWeight: 500,
              letterSpacing: '-.01em',
              color: traveler ? `${ele}.light` : 'inherit',
            }}
          >
            {label}
          </Box>
        </ButtonBase>
      </Tooltip>
      <IconButton
        className="favorite"
        size="small"
        aria-label={t('picker.favorite', {
          name: traveler ? `${name} (${element})` : name,
        })}
        aria-pressed={favorite}
        onClick={() =>
          database.charMeta.set(characterKey, { favorite: !favorite })
        }
        sx={{
          position: 'absolute',
          top: -3,
          right: 0,
          p: 0.5,
          color: favorite ? 'error.light' : 'text.primary',
          backgroundColor: giTokens.panelDark,
          '&:hover': { backgroundColor: giTokens.panelHover },
          '& svg': { fontSize: 14 },
        }}
      >
        {favorite ? <FavoriteIcon /> : <FavoriteBorderIcon />}
      </IconButton>
    </Box>
  )
})
