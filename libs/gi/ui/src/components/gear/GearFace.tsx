import { BootstrapTooltip, ImgIcon } from '@genshin-optimizer/common/ui'
import { characterAsset, imgAssets } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSlotKey,
  LocationKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import type { SxProps, Theme } from '@mui/material'
import { alpha, Box, ButtonBase, IconButton } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ArtifactDetails } from '../artifact/ArtifactTooltip'
import { ArtifactSlotName } from '../artifact/ArtifactTrans'
import { WeaponDetails } from '../weapon/WeaponDetails'
import { WeaponName, WeaponPassiveDesc } from '../weapon/WeaponTrans'
import {
  ArtifactPicture,
  pieceSx,
  SubstatLines,
  WeaponPicture,
  WeaponStatLines,
} from './GearParts'
import { PieceRatingLine } from './GearRating'

const focusSx = {
  '&.Mui-focusVisible, &:focus-visible': {
    outline: `2px solid ${giTokens.gold}`,
    outlineOffset: 2,
  },
} as const
const quickSx = {
  transition: 'background-color .12s, box-shadow .12s, border-color .12s',
} as const

/** What every piece's face takes */
interface FaceProps {
  /** What a click does, read out */
  label: string
  onClick?: () => void
  onEdit?: () => void
  /** Who wears it now, as a portrait on its picture (nobody: none) */
  wearer?: LocationKey
  /** Another member of the team wears it */
  taken?: boolean
  sx?: SxProps<Theme>
}

/**
 * A piece at a glance: its picture with its main stat on it, its substats beside that, each by its
 * icon and in the colour of its rolls. All else is on hover, and where its wearer's pieces are
 * rated (`GearRatingContext`) how many of its rolls count.
 */
export function ArtifactFace({
  art,
  hideValues = false,
  mainStatLevel,
  wearer,
  ...props
}: FaceProps & {
  art: ICachedArtifact
  /** Its stats by name only (a piece not rolled yet) */
  hideValues?: boolean
  /** The main stat as at this level, when the piece is lower */
  mainStatLevel?: number
}) {
  const { t } = useTranslation('page_team')
  return (
    <GearFace
      {...props}
      details={
        !hideValues && (
          <>
            <ArtifactDetails art={art} />
            <PieceRatingLine art={art} />
          </>
        )
      }
    >
      <ArtifactPicture
        art={art}
        t={t}
        mainStatLevel={mainStatLevel}
        hideValues={hideValues}
      >
        {wearer && <Wearer location={wearer} />}
      </ArtifactPicture>
      <span className="g-stats">
        <SubstatLines art={art} t={t} hideValues={hideValues} />
      </span>
    </GearFace>
  )
}

/** A weapon as a piece's face: its level and refinement on its picture, its two stats and its name */
export function WeaponFace({
  weapon,
  wearer,
  ...props
}: FaceProps & { weapon: ICachedWeapon }) {
  const { t } = useTranslation('page_team')
  return (
    <GearFace {...props} details={<WeaponDetails weapon={weapon} />}>
      <WeaponPicture weapon={weapon}>
        {wearer && <Wearer location={wearer} />}
      </WeaponPicture>
      <span className="g-stats">
        <WeaponStatLines weapon={weapon} t={t} />
        <span className="g-name">
          <WeaponName weaponKey={weapon.key} />
        </span>
      </span>
    </GearFace>
  )
}

/** A weapon's passive, cut to the lines left under its stats (all of it on hover) */
export function WeaponPassiveText({
  weapon: { key, refinement },
}: {
  weapon: Pick<ICachedWeapon, 'key' | 'refinement'>
}) {
  return (
    <Suspense fallback={null}>
      <Box
        component="span"
        className="g-passive"
        sx={{
          '&&&': {
            display: '-webkit-box',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: 3,
            whiteSpace: 'normal',
            overflow: 'hidden',
          },
          // (the translated text's own Typography would reset it to the body size)
          '& .MuiTypography-root': {
            fontSize: 'inherit',
            lineHeight: 'inherit',
            color: 'inherit',
          },
        }}
      >
        <WeaponPassiveDesc weaponKey={key} refineIndex={refinement - 1} />
      </Box>
    </Suspense>
  )
}

/** Tiles too narrow for the full size */
const SMALL = '@container (max-width: 189.9px)'
const TINY = '@container (max-width: 157.9px)'

const gearFaceSx = (theme: Theme) =>
  ({
    ...pieceSx(theme),
    // (how wide its stats are: its pencil stands beside them)
    '--stats': '88px',
    position: 'relative',
    minWidth: 0,
    containerType: 'inline-size',
    '& .g-face': {
      position: 'relative',
      display: 'flex',
      alignItems: 'stretch',
      justifyContent: 'flex-start',
      width: '100%',
      height: '100%',
      minHeight: 124,
      overflow: 'hidden',
      textAlign: 'left',
      borderRadius: '12px',
      backgroundColor: giTokens.panelDark,
      ...quickSx,
      ...focusSx,
      cursor: 'default',
      // (its edge, over its picture too)
      '&::after': {
        content: '""',
        position: 'absolute',
        inset: 0,
        borderRadius: 'inherit',
        boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
        pointerEvents: 'none',
        ...quickSx,
      },
    },
    '& button.g-face': {
      cursor: 'pointer',
      '&:hover': { backgroundColor: giTokens.panelRaised },
      '&:hover::after': {
        boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.34)}`,
      },
    },
    '&[data-taken] .g-face::after, &[data-taken] button.g-face:hover::after': {
      boxShadow: `inset 0 0 0 2px ${alpha(theme.palette.warning.main, 0.75)}`,
    },
    '& .g-wearer': {
      position: 'absolute',
      top: 5,
      right: 5,
      width: 26,
      height: 26,
      borderRadius: '50%',
      objectFit: 'cover',
      backgroundColor: giTokens.panelRaised,
      boxShadow: `0 0 0 1px ${alpha(giTokens.ink, 0.6)}`,
      transition: 'opacity .12s',
    },
    '& .g-name': {
      gridRow: '3 / 5',
      alignSelf: 'end',
      display: '-webkit-box',
      WebkitBoxOrient: 'vertical',
      WebkitLineClamp: 3,
      overflow: 'hidden',
      overflowWrap: 'anywhere',
      hyphens: 'auto',
      fontSize: 12,
      fontWeight: 550,
      lineHeight: 1.3,
      color: theme.palette.text.secondary,
    },
    '& .gear-edit': {
      position: 'absolute',
      top: 5,
      right: 'calc(var(--stats) + 5px)',
      width: 26,
      height: 26,
      padding: 0,
      opacity: 0,
      color: theme.palette.text.primary,
      backgroundColor: giTokens.panelRaised,
      boxShadow: `0 0 0 1px ${giTokens.hairlineStrong}`,
      transition: 'opacity .12s, background-color .12s',
      '& svg': { fontSize: 15 },
      '&:hover': { backgroundColor: giTokens.panelHover },
      ...focusSx,
    },
    '&:hover .gear-edit, &:focus-within .gear-edit': { opacity: 1 },
    // (its pencil is where its wearer's portrait was: the details on hover name them)
    '&[data-edit]:hover .g-wearer, &[data-edit]:focus-within .g-wearer': {
      opacity: 0,
    },
    '@media (hover: none)': {
      '& .gear-edit': {
        opacity: 1,
        '&::after': { content: '""', position: 'absolute', inset: '-7px' },
      },
      '&&[data-edit] .g-wearer': { top: 35, opacity: 1 },
    },
    [SMALL]: {
      '& .g-face, & .gear-edit': { '--stats': '83px' },
      '& .g-face': { minHeight: 114 },
      '& .g-stats': { padding: '6px 6px 6px 8px', fontSize: 15 },
      '& .g-chip': { height: 20, padding: '0 7px', fontSize: 12 },
      '& .g-level, & .g-wearer': { top: 4 },
      '& .g-level': { left: 4 },
      '& .g-wearer': { right: 4, width: 24, height: 24 },
      '& .g-refine': { right: 4, bottom: 4 },
      '& .g-main': {
        bottom: 4,
        gap: '3px',
        height: 22,
        padding: '0 7px 0 5px',
        fontSize: 14,
      },
      '& .g-name': { fontSize: 11.5 },
      '& .gear-edit': {
        top: 4,
        right: 'calc(var(--stats) + 4px)',
        width: 24,
        height: 24,
      },
    },
    [TINY]: {
      '& .g-face, & .gear-edit': { '--stats': '73px' },
      '& .g-face': { minHeight: 106 },
      '& .g-stats': { padding: '5px 4px 5px 7px', fontSize: 13.5 },
      '& .g-stat': { gap: '4px' },
      '& .g-chip': { padding: '0 6px', fontSize: 11.5 },
      '& .g-main': { padding: '0 6px 0 4px', fontSize: 13 },
      '& .g-name': { fontSize: 11 },
    },
  }) as const

function GearFace({
  label,
  onClick,
  onEdit,
  taken = false,
  sx,
  details,
  children,
}: Omit<FaceProps, 'wearer'> & {
  /** All about it, on hover */
  details: ReactNode
  /** Its picture and its stats */
  children: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const edit = t('gear.edit', 'Edit')
  return (
    <Box
      data-taken={taken || undefined}
      data-edit={!!onEdit || undefined}
      sx={[gearFaceSx, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      <BootstrapTooltip
        placement="top"
        disableInteractive
        describeChild
        enterDelay={250}
        enterNextDelay={250}
        title={details || ''}
      >
        <ButtonBase
          className="g-face"
          onClick={onClick}
          // (not `disabled`: that would hide its details on hover)
          component={onClick ? 'button' : 'div'}
          tabIndex={onClick ? undefined : -1}
          disableRipple={!onClick}
          aria-label={onClick ? label : undefined}
        >
          {children}
        </ButtonBase>
      </BootstrapTooltip>
      {onEdit && (
        <IconButton
          className="gear-edit"
          size="small"
          aria-label={edit}
          title={edit}
          onClick={onEdit}
        >
          <EditRoundedIcon />
        </IconButton>
      )}
    </Box>
  )
}

/** Who wears a piece, on its picture */
function Wearer({ location }: { location: Exclude<LocationKey, ''> }) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  return (
    <img
      className="g-wearer"
      src={characterAsset(
        database.chars.LocationToCharacterKey(location),
        'icon',
        gender
      )}
      alt=""
    />
  )
}

/** A slot with nothing in it; `onClick`: to fill it */
export function EmptyGearFace({
  slotKey,
  weaponTypeKey,
  onClick,
}: {
  slotKey?: ArtifactSlotKey
  weaponTypeKey?: WeaponTypeKey
  onClick?: () => void
}) {
  const { t } = useTranslation('page_weapon')
  return (
    <ButtonBase
      onClick={onClick}
      disabled={!onClick}
      sx={{
        width: '100%',
        minHeight: 60,
        height: '100%',
        flexDirection: 'column',
        gap: 0.5,
        px: 0.5,
        fontSize: 12.5,
        fontWeight: 600,
        color: 'text.secondary',
        borderRadius: '12px',
        border: `1px dashed ${alpha(giTokens.parchment, 0.2)}`,
        ...quickSx,
        ...focusSx,
        '&:hover': {
          color: 'text.primary',
          borderColor: alpha(giTokens.parchment, 0.4),
        },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', opacity: 0.6 }}>
        <ImgIcon
          src={
            slotKey
              ? imgAssets.slot[slotKey]
              : imgAssets.weaponTypes[weaponTypeKey ?? 'sword']
          }
          size={2}
        />
        {onClick && <AddRoundedIcon sx={{ fontSize: 18 }} />}
      </Box>
      {slotKey ? (
        <ArtifactSlotName slotKey={slotKey} />
      ) : (
        weaponTypeKey && t(`weaponType.${weaponTypeKey}`)
      )}
    </ButtonBase>
  )
}
