import {
  CardThemed,
  ModalWrapper,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import { getUnitStr } from '@genshin-optimizer/common/util'
import {
  artifactAsset,
  imgAssets,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import type { LocationKey, RarityKey } from '@genshin-optimizer/gi/consts'
import { getLevelString } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { IArtifact, ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import {
  getCharStat,
  getWeaponStat,
  weaponHasRefinement,
} from '@genshin-optimizer/gi/stats'
import { SlotIcon, StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  artFigureText,
  getMainStatDisplayStr,
} from '@genshin-optimizer/gi/util'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import type { Theme } from '@mui/material'
import { Box, IconButton, Skeleton, styled, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useCallback, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { iconAsset } from '../../util/iconAsset'
import { levelText, statName } from '../../util/statName'
import { ArtifactSetName, ArtifactSlotName } from '../artifact/ArtifactTrans'
import { CharacterName } from '../character/Trans'
import { weaponStatTexts } from '../gear/weaponStats'
import { WeaponName } from '../weapon/WeaponTrans'

/** What a number of the upload's table counts: pieces or characters of one kind */
export type UploadItems =
  | { kind: 'arts'; items: readonly IArtifact[] }
  | { kind: 'weapons'; items: readonly IWeapon[] }
  | { kind: 'chars'; items: readonly ICharacter[] }

const WIDE = 600
const rowHeight = (width: number) => (width < WIDE ? 74 : 50)

/** The best first: what must not get lost is at the top */
const sorted = <T extends { level: number }>(
  items: readonly T[],
  rarity: (item: T) => number
) => [...items].sort((a, b) => rarity(b) - rarity(a) || b.level - a.level)

/** Everything a number of the upload's table counts, a line each */
export function UploadItemsDialog({
  title,
  list,
  database,
  onClose,
}: {
  title: ReactNode
  list: UploadItems
  /** The database as it will be (a Traveler's wearer and gender are its own) */
  database: ArtCharDatabase
  onClose: () => void
}) {
  const { t } = useTranslation('settings')
  const titleId = useId()
  // (a line is made when it comes near the screen: there may be thousands)
  const line = useMemo((): ((at: number) => ReactNode) => {
    if (list.kind === 'arts') {
      const arts = sorted(list.items, (a) => a.rarity)
      return (at) => <ArtifactLine art={arts[at]} database={database} />
    }
    if (list.kind === 'weapons') {
      const weapons = sorted(list.items, (w) => getWeaponStat(w.key).rarity)
      return (at) => <WeaponLine weapon={weapons[at]} database={database} />
    }
    const chars = sorted(list.items, (c) => getCharStat(c.key).rarity)
    return (at) => <CharacterLine character={chars[at]} database={database} />
  }, [list, database])
  const row = useCallback((id: string) => line(+id), [line])
  const ids = useMemo(() => list.items.map((_, at) => `${at}`), [list])
  return (
    <ModalWrapper
      open
      onClose={onClose}
      aria-labelledby={titleId}
      containerProps={{ maxWidth: 'md' }}
    >
      <CardThemed>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            pl: 2,
            pr: 1,
            py: 1,
            borderBottom: `1px solid ${giTokens.hairline}`,
          }}
        >
          <Typography
            id={titleId}
            component="h2"
            sx={{ flexGrow: 1, minWidth: 0, fontSize: 17, fontWeight: 650 }}
          >
            {title}{' '}
            <Box
              component="span"
              sx={{
                fontWeight: 500,
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {ids.length.toLocaleString()}
            </Box>
          </Typography>
          <IconButton
            onClick={onClose}
            aria-label={t('uploadCard.buttons.close', 'Close')}
          >
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Box
          // (scrolls with the keyboard)
          tabIndex={0}
          sx={{
            maxHeight: 'calc(100dvh - 120px)',
            overflowY: 'auto',
            px: 2,
            py: 0.5,
          }}
        >
          {/* (the names of gear are not loaded on this page: they load in here, the page stays) */}
          <Suspense
            fallback={
              <Skeleton
                variant="rounded"
                height={Math.min(ids.length * 50, 500)}
                sx={{ my: 1 }}
              />
            }
          >
            <VirtualGrid
              ids={ids}
              minWidth={Number.POSITIVE_INFINITY}
              rowHeight={rowHeight}
              gap={0}
            >
              {row}
            </VirtualGrid>
          </Suspense>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

const NARROW = `@container (max-width: ${WIDE - 0.1}px)`

const Row = styled('div')(({ theme }: { theme: Theme }) => ({
  height: '100%',
  containerType: 'inline-size',
  borderBottom: `1px solid ${giTokens.hairline}`,
  'li:last-of-type > &': { borderBottom: 0 },
  '& .u-row': {
    display: 'grid',
    gridTemplateColumns: '36px minmax(0, 5fr) minmax(0, 6fr) 26px',
    alignItems: 'center',
    columnGap: '12px',
    height: '100%',
    fontSize: 13,
    fontVariantNumeric: 'tabular-nums',
  },
  '& .u-pic': {
    display: 'block',
    width: 36,
    height: 36,
    borderRadius: 8,
    objectFit: 'contain',
  },
  '& .u-name': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: 13.5,
    fontWeight: 600,
    lineHeight: 1.35,
  },
  '& .u-sub': {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    minWidth: 0,
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    lineHeight: 1.35,
    color: theme.palette.text.secondary,
    '& svg': { flexShrink: 0, fontSize: 14 },
    '& img': { width: 15, height: 15, opacity: 0.8 },
  },
  // (four places, so that the lines' substats stand under each other)
  '& .u-stats': {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
    gap: '8px',
  },
  '& .u-stat': {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    minWidth: 0,
    whiteSpace: 'nowrap',
    '& svg': { flexShrink: 0, fontSize: 14 },
  },
  '& .u-wearer': { width: 26, height: 26, borderRadius: '50%' },
  [NARROW]: {
    '& .u-row': {
      gridTemplateColumns: '36px minmax(0, 1fr) 26px',
      gridTemplateRows: '38px 20px',
      alignContent: 'center',
      rowGap: '2px',
    },
    '& .u-stats': { gridRow: 2, gridColumn: '1 / -1' },
    '& .u-end': { gridRow: 1, gridColumn: 3 },
  },
}))

function Line({
  picture,
  rarity,
  name,
  sub,
  stats,
  location,
  database,
}: {
  picture: string
  rarity: RarityKey
  name: ReactNode
  /** The line under the name */
  sub: ReactNode
  stats: ReactNode
  /** Who wears it */
  location?: LocationKey
  database: ArtCharDatabase
}) {
  return (
    <Row>
      <div className="u-row">
        <img
          className={`u-pic grad-${rarity}star`}
          src={picture}
          alt={`${rarity}★`}
          loading="lazy"
          decoding="async"
        />
        <div style={{ minWidth: 0 }}>
          <div className="u-name">{name}</div>
          <div className="u-sub">{sub}</div>
        </div>
        <div className="u-stats">{stats}</div>
        <div className="u-end">
          {location && <Wearer location={location} database={database} />}
        </div>
      </div>
    </Row>
  )
}

function Wearer({
  location,
  database,
}: {
  location: Exclude<LocationKey, ''>
  database: ArtCharDatabase
}) {
  const { t } = useTranslation('charNames_gen')
  const key = database.chars.LocationToCharacterKey(location)
  const name = t(
    location === 'Traveler' ? `Traveler${database.gender}` : location
  )
  return (
    <img
      className="u-wearer"
      src={iconAsset(key, database.gender)}
      alt={name}
      title={name}
      loading="lazy"
      decoding="async"
    />
  )
}

const stat = (key: string, text: string) => (
  <span key={key} className="u-stat" title={statName(key)}>
    <StatIcon statKey={key as never} iconProps={{ fontSize: 'inherit' }} />
    {text}
  </span>
)

function ArtifactLine({
  art,
  database,
}: {
  art: IArtifact
  database: ArtCharDatabase
}) {
  const { setKey, slotKey, rarity, level, mainStatKey, substats } = art
  return (
    <Line
      picture={artifactAsset(setKey, slotKey)}
      rarity={rarity}
      name={<ArtifactSetName setKey={setKey} />}
      sub={
        <>
          <SlotIcon slotKey={slotKey} iconProps={{ fontSize: 'inherit' }} />
          <span>
            +{level} <ArtifactSlotName slotKey={slotKey} />
          </span>
          {stat(mainStatKey, getMainStatDisplayStr(mainStatKey, rarity, level))}
        </>
      }
      stats={substats.map(({ key, value }) => {
        if (!key || !value) return null
        const unit = getUnitStr(key)
        return stat(key, `${artFigureText(value, unit)}${unit}`)
      })}
      location={art.location}
      database={database}
    />
  )
}

function WeaponLine({
  weapon,
  database,
}: {
  weapon: IWeapon
  database: ArtCharDatabase
}) {
  const { key, level, ascension, refinement, location } = weapon
  const { rarity, weaponType } = getWeaponStat(key)
  return (
    <Line
      picture={weaponAsset(key, ascension >= 2)}
      rarity={rarity}
      name={<WeaponName weaponKey={key} />}
      sub={
        <>
          <img src={imgAssets.weaponTypes[weaponType]} alt="" />
          <span>
            {levelText(getLevelString(level, ascension))}
            {weaponHasRefinement(key) && ` · R${refinement}`}
          </span>
        </>
      }
      stats={weaponStatTexts(weapon).map(({ key, text }) => stat(key, text))}
      location={location}
      database={database}
    />
  )
}

function CharacterLine({
  character: { key, level, ascension, constellation, talent },
  database,
}: {
  character: ICharacter
  database: ArtCharDatabase
}) {
  return (
    <Line
      picture={iconAsset(key, database.gender)}
      rarity={getCharStat(key).rarity}
      name={<CharacterName characterKey={key} gender={database.gender} />}
      sub={
        <span>
          {levelText(level > 90 ? level : getLevelString(level, ascension))} · C
          {constellation}
        </span>
      }
      stats={
        <span className="u-stat">
          {[talent.auto, talent.skill, talent.burst].join(' / ')}
        </span>
      }
      database={database}
    />
  )
}
