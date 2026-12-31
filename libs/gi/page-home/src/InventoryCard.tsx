import {
  useDataManagerKeys,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { lazyPart } from '@genshin-optimizer/common/react-util'
import { AnvilIcon } from '@genshin-optimizer/common/svgicons'
import { objKeyMap } from '@genshin-optimizer/common/util'
import type { ArtifactSetKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allElementKeys,
  allWeaponTypeKeys,
} from '@genshin-optimizer/gi/consts'
import { useDatabase, useTeamCounts } from '@genshin-optimizer/gi/db-ui'
import { coreStats, getCharEle } from '@genshin-optimizer/gi/stats'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { TeamIcon } from '@genshin-optimizer/gi/ui'
import PeopleIcon from '@mui/icons-material/People'
import { alpha, Box, ButtonBase } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { SectionTitle } from './SectionTitle'

// (the pictures are only needed once there is something to show: a first visit waits for none)
const CharacterArt = lazyPart(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.CharacterArt }))
)
const ArtifactTileArt = lazyPart(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.ArtifactTileArt }))
)
const WeaponTileArt = lazyPart(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.WeaponTileArt }))
)
const WeaponTypeIcon = lazyPart(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.WeaponTypeIcon }))
)
const HomeElementIcon = lazyPart(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.HomeElementIcon }))
)
const HomeSlotIcon = lazyPart(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.HomeSlotIcon }))
)
/** Fetches the script they are all in */
export const tileArtAhead = CharacterArt.ahead

/** What the inventory holds, each a way in: how many, and of which kind (nothing yet: not shown) */
export default function InventoryCard() {
  const { t } = useTranslation(['page_home', 'ui'])
  const titleId = useId()
  const database = useDatabase()
  const charKeys = useDataManagerKeys(database.chars)
  const weapons = useDataManagerValues(database.weapons)
  const arts = useDataManagerValues(database.arts)
  const teamCounts = useTeamCounts(database)
  const teamIds = useDataManagerKeys(database.teams)

  const chars = useMemo(() => {
    const tally = objKeyMap(allElementKeys, () => 0)
    charKeys.forEach((ck) => tally[getCharEle(ck)]++)
    return {
      tally,
      featured:
        charKeys.find((ck) => database.charMeta.get(ck).favorite) ??
        charKeys[0],
    }
  }, [charKeys, database])
  const weapon = useMemo(() => {
    const tally = objKeyMap(allWeaponTypeKeys, () => 0)
    let top: WeaponKey | undefined
    const rarity = (key: WeaponKey) => coreStats.weapon.data[key].rarity
    for (const { key } of weapons) {
      tally[coreStats.weapon.data[key].weaponType]++
      if (!top || rarity(key) > rarity(top)) top = key
    }
    return { tally, top }
  }, [weapons])
  const artifact = useMemo(() => {
    const tally = objKeyMap(allArtifactSlotKeys, () => 0)
    const sets = new Map<ArtifactSetKey, number>()
    for (const { slotKey, setKey } of arts) {
      tally[slotKey]++
      sets.set(setKey, (sets.get(setKey) ?? 0) + 1)
    }
    return { tally, top: [...sets].sort(([, a], [, b]) => b - a)[0]?.[0] }
  }, [arts])
  // (someone of an earlier team: the latest is pictured above)
  const lead = useMemo(() => {
    const [latest, ...members] = teamIds
      .flatMap((id) => database.teams.get(id) ?? [])
      .sort((a, b) => b.lastEdit - a.lastEdit)
      .map(({ loadoutData }) =>
        loadoutData.flatMap(
          (datum) =>
            (datum && database.teamChars.get(datum.teamCharId)?.key) || []
        )
      )
    const shown = new Set([...(latest ?? []), chars.featured])
    return members.flat().find((key) => !shown.has(key)) ?? latest?.[0]
  }, [teamIds, database, chars.featured])

  if (!charKeys.length && !weapons.length && !arts.length && !teamIds.length)
    return null
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{ display: 'flex', flexDirection: 'column' }}
    >
      <SectionTitle id={titleId}>{t('inventoryCard.title')}</SectionTitle>
      <Box
        sx={{
          flex: 1,
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gridAutoRows: 'minmax(124px, 1fr)',
        }}
      >
        <Tile
          to="/characters"
          icon={<PeopleIcon />}
          label={t('ui:tabs.characters')}
          count={charKeys.length}
          art={chars.featured && <CharacterArt characterKey={chars.featured} />}
        >
          {allElementKeys.map((ele) => (
            <Of
              key={ele}
              icon={<HomeElementIcon ele={ele} />}
              count={chars.tally[ele]}
            />
          ))}
        </Tile>
        <Tile
          to="/weapons"
          icon={<AnvilIcon />}
          label={t('ui:tabs.weapons')}
          count={weapons.length}
          art={weapon.top && <WeaponTileArt weaponKey={weapon.top} />}
        >
          {allWeaponTypeKeys.map((type) => (
            <Of
              key={type}
              icon={<WeaponTypeIcon weaponType={type} />}
              count={weapon.tally[type]}
            />
          ))}
        </Tile>
        <Tile
          to="/artifacts"
          icon={<FlowerIcon />}
          label={t('ui:tabs.artifacts')}
          count={arts.length}
          art={artifact.top && <ArtifactTileArt setKey={artifact.top} />}
        >
          {allArtifactSlotKeys.map((slot) => (
            <Of
              key={slot}
              icon={<HomeSlotIcon slotKey={slot} />}
              count={artifact.tally[slot]}
            />
          ))}
        </Tile>
        <Tile
          to="/teams"
          icon={<TeamIcon />}
          label={t('ui:tabs.teams')}
          count={teamCounts.teams}
          art={lead && <CharacterArt characterKey={lead} />}
        >
          {!!teamCounts.versions &&
            t('inventoryCard.versions', {
              defaultValue_one: '+ {{count}} variant',
              defaultValue_other: '+ {{count}} variants',
              count: teamCounts.versions,
            })}
        </Tile>
      </Box>
    </Box>
  )
}

function Tile({
  to,
  icon,
  label,
  count,
  art,
  children,
}: {
  to: string
  icon: ReactNode
  label: string
  count: number
  /** Behind its right side */
  art?: ReactNode
  /** Of which kind they are */
  children: ReactNode
}) {
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      sx={{
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        textAlign: 'left',
        p: 1.75,
        borderRadius: '12px',
        bgcolor: giTokens.panel,
        border: `1px solid ${giTokens.hairline}`,
        fontVariantNumeric: 'tabular-nums',
        transition: 'border-color .12s',
        '& .member-art': { transition: 'filter .16s' },
        '&:hover': {
          borderColor: giTokens.hairlineStrong,
          '& .member-art': { filter: 'brightness(1.16)' },
        },
        '&.Mui-focusVisible': {
          outline: `2px solid ${giTokens.gold}`,
          outlineOffset: 2,
        },
      }}
    >
      {art && (
        <>
          <Suspense fallback={null}>{art}</Suspense>
          <Box aria-hidden sx={scrimSx} />
        </>
      )}
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          fontSize: 13.5,
          fontWeight: 600,
          color: 'text.secondary',
          '& .MuiSvgIcon-root': { fontSize: 17 },
        }}
      >
        {icon}
        {label}
      </Box>
      <Box
        sx={{
          position: 'relative',
          mt: 0.5,
          fontSize: { xs: 26, sm: 30 },
          fontWeight: 650,
          letterSpacing: '-0.025em',
          lineHeight: 1.1,
        }}
      >
        {count.toLocaleString()}
      </Box>
      <Box
        sx={{
          position: 'relative',
          mt: 'auto',
          pt: 1,
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: 1,
          rowGap: 0.25,
          fontSize: 12.5,
          fontWeight: 600,
          color: 'text.secondary',
        }}
      >
        {children}
      </Box>
    </ButtonBase>
  )
}

/** Keeps a tile's text readable over its art, the art showing at the top right */
const scrimSx = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  background: [
    `linear-gradient(to top, ${alpha(giTokens.panel, 0.94)}, ${alpha(giTokens.panel, 0.86)} 36px, ${alpha(giTokens.panel, 0)} 84px)`,
    `linear-gradient(90deg, ${giTokens.panel} 8%, ${alpha(giTokens.panel, 0.86)} 38%, ${alpha(giTokens.panel, 0.25)} 74%, ${alpha(giTokens.panel, 0)} 100%)`,
  ].join(', '),
} as const

/** How many of one kind (none: left out) */
function Of({ icon, count }: { icon: ReactNode; count: number }) {
  if (!count) return null
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        '& svg, & img': { width: 14, height: 14 },
      }}
    >
      <Suspense
        fallback={<Box component="span" sx={{ width: 14, height: 14 }} />}
      >
        {icon}
      </Suspense>
      {count}
    </Box>
  )
}
