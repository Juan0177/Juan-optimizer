import {
  CardThemed,
  ImgIcon,
  ModalWrapper,
  SolidToggleButtonGroup,
  StarsDisplay,
} from '@genshin-optimizer/common/ui'
import { imgAssets, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey, RefinementKey } from '@genshin-optimizer/gi/consts'
import {
  allRefinementKeys,
  maxLevel,
  maxLevelLow,
  weaponMaxAscension,
} from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useDatabase, useWeapon } from '@genshin-optimizer/gi/db-ui'
import {
  getCharStat,
  getWeaponStat,
  weaponHasRefinement,
} from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import {
  Box,
  Button,
  IconButton,
  ToggleButton,
  Typography,
} from '@mui/material'
import { useCallback, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDeleteGear } from '../../util'
import { LocationAutocomplete } from '../character'
import { rowStatName } from '../gear/GearParts'
import { weaponStatTexts } from '../gear/weaponStats'
import { WeaponLevelSelect } from './WeaponLevelSelect'
import { WeaponSelectionModal } from './WeaponSelectionModal'
import { WeaponName, WeaponPassiveDesc, WeaponPassiveName } from './WeaponTrans'

/** A weapon of the inventory: its level and refinement, what it does then, and who wears it */
export function WeaponEditor({
  weaponId,
  footer = false,
  onClose,
}: {
  /** Open while it names a weapon */
  weaponId: string
  /** With its wearer and Delete */
  footer?: boolean
  onClose: () => void
}) {
  const weapon = useWeapon(weaponId)
  const titleId = useId()
  if (!weapon) return null
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'sm' }}
      aria-labelledby={titleId}
    >
      <Content
        weapon={weapon}
        footer={footer}
        onClose={onClose}
        titleId={titleId}
      />
    </ModalWrapper>
  )
}

const labelSx = {
  fontSize: 12.5,
  fontWeight: 600,
  color: 'text.secondary',
} as const

function Content({
  weapon,
  footer,
  onClose,
  titleId,
}: {
  weapon: ICachedWeapon
  footer: boolean
  onClose: () => void
  titleId: string
}) {
  const { t } = useTranslation(['page_weapon', 'ui'])
  const { t: tp } = useTranslation('page_team')
  const database = useDatabase()
  const deleteGear = useDeleteGear()
  const [choosing, setChoosing] = useState(false)
  const { id, key, level, ascension, refinement, lock, location } = weapon
  const { rarity, weaponType } = getWeaponStat(key)
  const refined = weaponHasRefinement(key)
  const change = useCallback(
    (weapon: Partial<ICachedWeapon>) => {
      database.weapons.set(id, weapon)
    },
    [database, id]
  )
  const canWear = useCallback(
    (ck: CharacterKey) => getCharStat(ck).weaponType === weaponType,
    [weaponType]
  )
  const keptBy = location
    ? t('cantDeleteUsed', 'A weapon someone wears can’t be deleted')
    : lock
      ? t('cantDeleteLock')
      : undefined
  return (
    <CardThemed
      sx={{
        p: { xs: 1.5, sm: 2.5 },
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
        <Box
          className={`grad-${rarity}star`}
          sx={{
            width: 72,
            height: 72,
            flexShrink: 0,
            borderRadius: '12px',
            overflow: 'hidden',
          }}
        >
          <Box
            component="img"
            src={weaponAsset(key, ascension >= 2)}
            alt=""
            sx={{ display: 'block', width: '100%', height: '100%' }}
          />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, pt: 0.5 }}>
          <Button
            id={titleId}
            color="inherit"
            title={t('editor.changeKey', 'Make it another weapon')}
            endIcon={<ExpandMoreRoundedIcon />}
            onClick={() => setChoosing(true)}
            sx={{
              ml: -1,
              px: 1,
              py: 0.25,
              fontSize: 18,
              fontWeight: 650,
              lineHeight: 1.3,
              textAlign: 'left',
              '& .MuiButton-endIcon': { color: 'text.secondary' },
            }}
          >
            <span>
              <WeaponName weaponKey={key} />
            </span>
          </Button>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 0.75,
              mt: 0.25,
              fontSize: 13,
              color: 'text.secondary',
            }}
          >
            <Box
              component="span"
              sx={{ display: 'inline-flex', fontSize: 15, lineHeight: 1 }}
            >
              <StarsDisplay stars={rarity} colored inline />
            </Box>
            <Box
              component="span"
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
            >
              <ImgIcon src={imgAssets.weaponTypes[weaponType]} size={1.3} />
              {t(`weaponType.${weaponType}`)}
            </Box>
          </Box>
        </Box>
        <Box sx={{ display: 'flex', mr: -1, mt: -0.5 }}>
          <IconButton
            aria-pressed={lock}
            aria-label={t('ui:locked')}
            title={lock ? t('ui:locked') : t('ui:unlocked')}
            onClick={() => change({ lock: !lock })}
            sx={{ color: lock ? 'text.primary' : 'text.secondary' }}
          >
            {lock ? <LockRoundedIcon /> : <LockOpenRoundedIcon />}
          </IconButton>
          <IconButton onClick={onClose} aria-label={t('ui:close', 'Close')}>
            <CloseRoundedIcon />
          </IconButton>
        </Box>
      </Box>
      <WeaponSelectionModal
        show={choosing}
        onHide={() => setChoosing(false)}
        onSelect={(newKey) => {
          // (a 1–2★ at its highest level becomes one at the highest of a 3★ or better)
          const raise =
            !refined && level === maxLevelLow && weaponHasRefinement(newKey)
          change({
            key: newKey,
            ...(raise && { level: maxLevel, ascension: weaponMaxAscension[5] }),
          })
        }}
        weaponTypeFilter={weaponType}
      />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: refined
              ? 'minmax(0, 200px) minmax(0, 1fr)'
              : 'minmax(0, 200px)',
          },
          alignItems: 'center',
          gap: 2,
        }}
      >
        <WeaponLevelSelect
          level={level}
          ascension={ascension}
          setBoth={change}
          useLow={!refined}
        />
        {refined && (
          <SolidToggleButtonGroup
            quiet
            exclusive
            fullWidth
            size="small"
            value={refinement}
            aria-label={t('editor.refinement', 'Refinement')}
            onChange={(_, refinement: RefinementKey | null) =>
              refinement && change({ refinement })
            }
          >
            {allRefinementKeys.map((r) => (
              <ToggleButton
                key={r}
                value={r}
                title={t('ui:refinement', { value: r })}
              >
                R{r}
              </ToggleButton>
            ))}
          </SolidToggleButtonGroup>
        )}
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: 4,
          rowGap: 1,
          px: 1.5,
          py: 1.25,
          borderRadius: 1,
          bgcolor: giTokens.panelDark,
          boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
        }}
      >
        {weaponStatTexts(weapon).map(({ key, text }) => (
          <Box key={key}>
            <Box
              sx={{
                ...labelSx,
                fontWeight: 500,
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                '& svg': { fontSize: 14 },
              }}
            >
              <StatIcon statKey={key as never} />
              {rowStatName(key, tp)}
            </Box>
            <Typography
              sx={{
                fontSize: 17,
                fontWeight: 650,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {text}
            </Typography>
          </Box>
        ))}
      </Box>
      {refined && (
        <Box>
          <Typography
            component="h3"
            sx={{ fontSize: 14, fontWeight: 650, mb: 0.5 }}
          >
            <WeaponPassiveName weaponKey={key} />
          </Typography>
          <Typography
            component="div"
            sx={{
              fontSize: 14,
              lineHeight: 1.55,
              color: 'text.secondary',
              // (the translated text's own Typography would reset it to the body size)
              '& .MuiTypography-root': {
                fontSize: 'inherit',
                lineHeight: 'inherit',
              },
            }}
          >
            <WeaponPassiveDesc weaponKey={key} refineIndex={refinement - 1} />
          </Typography>
        </Box>
      )}
      {footer && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            pt: 2,
            borderTop: `1px solid ${giTokens.hairline}`,
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <LocationAutocomplete
              location={location}
              setLocation={(location) => change({ location })}
              filter={canWear}
              // (a weapon someone wears can only go to someone else)
              autoCompleteProps={
                location
                  ? {
                      disableClearable: true,
                      getOptionDisabled: ({ key }) => !key,
                    }
                  : undefined
              }
            />
          </Box>
          <span title={keptBy}>
            <Button
              color="error"
              variant="outlined"
              disabled={!!keptBy}
              startIcon={<DeleteOutlineRoundedIcon />}
              onClick={() => {
                deleteGear({ weaponIds: [id] })
                onClose()
              }}
            >
              {t('ui:delete', 'Delete')}
            </Button>
          </span>
        </Box>
      )}
    </CardThemed>
  )
}
