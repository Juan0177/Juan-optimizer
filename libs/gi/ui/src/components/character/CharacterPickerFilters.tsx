import { toggleArr } from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import {
  allCharacterRarityKeys,
  allElementKeys,
  allWeaponTypeKeys,
  type CharacterRarityKey,
  type ElementKey,
  type RegionKey,
  type WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import FavoriteIcon from '@mui/icons-material/Favorite'
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import StarRoundedIcon from '@mui/icons-material/StarRounded'
import { alpha, Box, ButtonBase, styled, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'

export type PickerFilters = {
  nation: RegionKey | 'other' | ''
  element: ElementKey[]
  weaponType: WeaponTypeKey[]
  rarity?: CharacterRarityKey
  favorites: boolean
}

export const emptyFilters: PickerFilters = {
  nation: '',
  element: [],
  weaponType: [],
  favorites: false,
}

const FilterGroup = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: 4,
  alignItems: 'center',
  [theme.breakpoints.down('md')]: { gap: 1 },
  [theme.breakpoints.down('sm')]: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
}))

const Label = styled('span')(({ theme }) => ({
  color: theme.palette.text.secondary,
  fontSize: 13,
  marginRight: 6,
  [theme.breakpoints.down(1000)]: { display: 'none' },
}))

const Toggle = styled(ButtonBase)(({ theme }) => ({
  fontSize: 14,
  fontWeight: 600,
  height: 36,
  minWidth: 36,
  padding: '0 6px',
  borderRadius: 8,
  color: theme.palette.text.secondary,
  '&:hover': { backgroundColor: theme.palette.action.hover },
  '&[aria-pressed="true"]': {
    boxShadow: 'inset 0 0 0 1px currentColor',
    backgroundColor: alpha(giTokens.parchment, 0.09),
    color: theme.palette.text.primary,
  },
  [theme.breakpoints.between('sm', 700)]: { minWidth: 30, padding: '0 3px' },
  [theme.breakpoints.down('sm')]: {
    height: 40,
    minWidth: 32,
    padding: '0 4px',
    flex: 1,
  },
}))

function StarCount({ rarity }: { rarity: number }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        color: rarity === 5 ? 'warning.light' : '#bc9aeb',
        fontWeight: 600,
      }}
    >
      {rarity}
      <StarRoundedIcon sx={{ fontSize: '1.2em' }} />
    </Box>
  )
}

export function CharacterPickerFilters({
  value,
  onChange,
  expanded,
}: {
  value: PickerFilters
  onChange: (value: PickerFilters) => void
  expanded: boolean
}) {
  const { t } = useTranslation([
    'page_character',
    'page_weapon',
    'sheet_gen',
    'ui',
  ])
  const { element, weaponType, rarity, favorites } = value
  const active = !!(
    value.nation ||
    element.length ||
    weaponType.length ||
    rarity ||
    favorites
  )
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: { xs: 0.5, sm: 0.75, md: 3 },
        flexWrap: 'wrap',
      }}
    >
      <FilterGroup role="group" aria-label={t('picker.element')}>
        <Label>{t('picker.element')}</Label>
        {allElementKeys.map((ele) => {
          const name = t(`sheet_gen:element.${ele}`)
          return (
            <Tooltip title={name} key={ele}>
              <Toggle
                aria-label={name}
                aria-pressed={element.includes(ele)}
                onClick={() =>
                  onChange({ ...value, element: toggleArr(element, ele) })
                }
                sx={(theme) => ({
                  '&, &[aria-pressed="true"]': {
                    color: theme.palette[ele].light,
                  },
                  '&[aria-pressed="true"]': {
                    backgroundColor: alpha(theme.palette[ele].main, 0.18),
                  },
                })}
              >
                <ElementIcon ele={ele} iconProps={{ sx: { fontSize: 22 } }} />
              </Toggle>
            </Tooltip>
          )
        })}
      </FilterGroup>
      <Box
        sx={{
          display: { xs: expanded ? 'flex' : 'none', sm: 'flex' },
          width: { xs: '100%', sm: 'auto' },
          alignItems: 'center',
          gap: { xs: 0.5, sm: 0.75, md: 3 },
          order: { xs: 1, sm: 0 },
        }}
      >
        <FilterGroup
          role="group"
          aria-label={t('page_weapon:filters.groups.weapon')}
        >
          <Label>{t('page_weapon:filters.groups.weapon')}</Label>
          {allWeaponTypeKeys.map((weapon) => {
            const name = t(`page_weapon:weaponType.${weapon}`)
            return (
              <Tooltip title={name} key={weapon}>
                <Toggle
                  aria-label={name}
                  aria-pressed={weaponType.includes(weapon)}
                  onClick={() =>
                    onChange({
                      ...value,
                      weaponType: toggleArr(weaponType, weapon),
                    })
                  }
                >
                  <img
                    src={imgAssets.weaponTypes?.[weapon]}
                    width={23}
                    height={23}
                    alt=""
                  />
                </Toggle>
              </Tooltip>
            )
          })}
        </FilterGroup>
        <FilterGroup role="group" aria-label={t('ui:sortMap.rarity')}>
          <Label>{t('ui:sortMap.rarity')}</Label>
          {allCharacterRarityKeys.map((star) => (
            <Toggle
              key={star}
              aria-label={t('picker.rarity', { count: star })}
              aria-pressed={rarity === star}
              onClick={() =>
                onChange({
                  ...value,
                  rarity: rarity === star ? undefined : star,
                })
              }
            >
              <StarCount rarity={star} />
            </Toggle>
          ))}
        </FilterGroup>
        <Tooltip title={t('picker.favorites')}>
          <Toggle
            aria-label={t('picker.favorites')}
            aria-pressed={favorites}
            onClick={() => onChange({ ...value, favorites: !favorites })}
          >
            {favorites ? (
              <FavoriteIcon fontSize="small" color="error" />
            ) : (
              <FavoriteBorderIcon fontSize="small" />
            )}
          </Toggle>
        </Tooltip>
      </Box>
      <Tooltip title={active ? t('picker.clear') : ''}>
        <Toggle
          aria-label={t('picker.clear')}
          disabled={!active}
          onClick={() => onChange(emptyFilters)}
          sx={{
            ml: { sm: 'auto' },
            flex: '0 0 auto',
            '&:disabled': { opacity: { xs: 0.4, sm: 0 } },
          }}
        >
          <RestartAltIcon fontSize="small" />
        </Toggle>
      </Tooltip>
    </Box>
  )
}
