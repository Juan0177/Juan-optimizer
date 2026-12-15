import {
  useDataManagerKeys,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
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
import { bentoActionTileSx, TeamIcon, TILE } from '@genshin-optimizer/gi/ui'
import PeopleIcon from '@mui/icons-material/People'
import { alpha, Box, ButtonBase, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'

// Artwork maps (libs/gi/assets, char-cards) and TeamCard are only needed once the user actually has
// inventory/teams: lazy-loading them keeps a first-time empty-inventory load tiny and fast.
const CharacterArt = lazy(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.CharacterArt }))
)
const ArtifactTileArt = lazy(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.ArtifactTileArt }))
)
const WeaponTileArt = lazy(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.WeaponTileArt }))
)
const WeaponTypeIcon = lazy(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.WeaponTypeIcon }))
)
const HomeElementIcon = lazy(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.HomeElementIcon }))
)
const HomeSlotIcon = lazy(() =>
  import('./HomeTileArt.js').then((m) => ({ default: m.HomeSlotIcon }))
)
const RecentTeams = lazy(() =>
  import('./RecentTeams.js').then((m) => ({ default: m.RecentTeams }))
)

const iconPlaceholder = (
  <Box
    component="span"
    aria-hidden
    sx={{ width: 16, height: 16, display: 'inline-block' }}
  />
)

/** Inventory at a glance: one tile per collection (count + breakdown) and the latest teams. */
export default function InventoryCard() {
  const { t } = useTranslation(['page_home', 'ui'])
  const database = useDatabase()
  const charKeys = useDataManagerKeys(database.chars)
  const weapons = useDataManagerValues(database.weapons)
  const arts = useDataManagerValues(database.arts)
  // values: re-render when a team is edited, so "recent" stays current
  const teams = useDataManagerValues(database.teams)
  const teamIds = useDataManagerKeys(database.teams)
  const teamCounts = useTeamCounts(database)
  const numLoadouts = useDataManagerKeys(database.teamChars).length

  const charTally = objKeyMap(allElementKeys, () => 0)
  charKeys.forEach((ck) => charTally[getCharEle(ck)]++)
  const weaponTally = objKeyMap(allWeaponTypeKeys, () => 0)
  weapons.forEach((w) => weaponTally[coreStats.weapon.data[w.key].weaponType]++)
  const slotTally = objKeyMap(allArtifactSlotKeys, () => 0)
  arts.forEach((art) => slotTally[art.slotKey]++)
  const setTally: Partial<Record<ArtifactSetKey, number>> = {}
  arts.forEach((art) => {
    setTally[art.setKey] = (setTally[art.setKey] ?? 0) + 1
  })

  const recentTeamIds =
    teams &&
    teamIds
      .map((id) => [id, database.teams.get(id)?.lastEdit ?? 0] as const)
      .sort(([, a], [, b]) => b - a)
      .map(([id]) => id)
      .slice(0, 6)

  // each tile's art: the latest team's first member, a favourite (else another character), the
  // rarest weapon, the most common set
  const latestTeam = recentTeamIds[0]
    ? database.teams.get(recentTeamIds[0])
    : undefined
  const teamLead = latestTeam?.loadoutData.flatMap((datum) => {
    const key =
      datum?.teamCharId && database.teamChars.get(datum.teamCharId)?.key
    return key ? [key] : []
  })[0]
  const others = charKeys.filter((ck) => ck !== teamLead)
  const featured =
    others.find((ck) => database.charMeta.get(ck).favorite) ??
    others[0] ??
    teamLead
  const topWeapon = weapons.reduce<WeaponKey | undefined>(
    (best, w) =>
      !best ||
      coreStats.weapon.data[w.key].rarity > coreStats.weapon.data[best].rarity
        ? w.key
        : best,
    undefined
  )
  const topSet = (Object.entries(setTally) as [ArtifactSetKey, number][]).sort(
    ([, a], [, b]) => b - a
  )[0]?.[0]

  return (
    <Box component="section" aria-labelledby="inventory-title">
      <SectionTitle id="inventory-title">
        {t('inventoryCard.title')}
      </SectionTitle>
      {/* (phones: two compact tiles a row, the counts only; wider, a large tile beside a small one) */}
      <Box
        sx={{
          containerType: 'inline-size',
        }}
      >
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
            '& > *': { gridColumn: 'span 6' },
            '@container (min-width: 900px)': {
              '& > .tile-large': { gridColumn: 'span 7' },
              '& > .tile-small': { gridColumn: 'span 5' },
            },
          }}
        >
          <StatTile
            className="tile-large"
            delay={0}
            to="/characters"
            icon={<PeopleIcon />}
            label={t('ui:tabs.characters')}
            count={charKeys.length}
            art={
              featured && (
                <Suspense fallback={null}>
                  <CharacterArt characterKey={featured} />
                </Suspense>
              )
            }
            breakdown={allElementKeys.map(
              (ele) =>
                !!charTally[ele] && (
                  <Breakdown
                    key={ele}
                    icon={
                      <Suspense fallback={iconPlaceholder}>
                        <HomeElementIcon ele={ele} />
                      </Suspense>
                    }
                  >
                    {charTally[ele]}
                  </Breakdown>
                )
            )}
          />
          <StatTile
            className="tile-small"
            delay={60}
            to="/teams"
            icon={<TeamIcon />}
            label={t('ui:tabs.teams')}
            count={teamCounts.teams}
            art={
              teamLead && (
                <Suspense fallback={null}>
                  <CharacterArt characterKey={teamLead} />
                </Suspense>
              )
            }
            breakdown={
              <Typography variant="body2" color="text.secondary">
                {!!teamCounts.versions &&
                  `${t('inventoryCard.versions', {
                    defaultValue_one: '+ {{count}} version',
                    defaultValue_other: '+ {{count}} versions',
                    count: teamCounts.versions,
                  })} · `}
                {t('inventoryCard.loadouts', { count: numLoadouts })}
              </Typography>
            }
          />
          <StatTile
            className="tile-small"
            delay={120}
            to="/artifacts"
            icon={<FlowerIcon />}
            label={t('ui:tabs.artifacts')}
            count={arts.length}
            art={
              topSet && (
                <Suspense fallback={null}>
                  <ArtifactTileArt setKey={topSet} />
                </Suspense>
              )
            }
            breakdown={allArtifactSlotKeys.map(
              (slot) =>
                !!slotTally[slot] && (
                  <Breakdown
                    key={slot}
                    icon={
                      <Suspense fallback={iconPlaceholder}>
                        <HomeSlotIcon slotKey={slot} />
                      </Suspense>
                    }
                  >
                    {slotTally[slot]}
                  </Breakdown>
                )
            )}
          />
          <StatTile
            className="tile-large"
            delay={180}
            to="/weapons"
            icon={<AnvilIcon />}
            label={t('ui:tabs.weapons')}
            count={weapons.length}
            art={
              topWeapon && (
                <Suspense fallback={null}>
                  <WeaponTileArt weaponKey={topWeapon} />
                </Suspense>
              )
            }
            breakdown={allWeaponTypeKeys.map(
              (wt) =>
                !!weaponTally[wt] && (
                  <Breakdown
                    key={wt}
                    icon={
                      <Suspense fallback={iconPlaceholder}>
                        <WeaponTypeIcon weaponType={wt} />
                      </Suspense>
                    }
                  >
                    {weaponTally[wt]}
                  </Breakdown>
                )
            )}
          />
        </Box>
      </Box>
      {recentTeamIds.length > 0 && (
        <Suspense fallback={null}>
          <RecentTeams teamIds={recentTeamIds} />
        </Suspense>
      )}
    </Box>
  )
}

export function SectionTitle({
  children,
  id,
}: {
  children: ReactNode
  id?: string
}) {
  return (
    <Typography
      variant="h6"
      component="h2"
      id={id}
      sx={{ mb: 1.25, fontSize: '1.0625rem' }}
    >
      {children}
    </Typography>
  )
}

function StatTile({
  to,
  icon,
  label,
  count,
  breakdown,
  art,
  className,
  delay,
}: {
  to: string
  icon: ReactNode
  label: string
  count: number
  breakdown: ReactNode
  /** Behind the tile's right side */
  art?: ReactNode
  className: string
  /** When it comes in (ms) */
  delay: number
}) {
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      className={className}
      sx={(theme) => ({
        ...bentoActionTileSx(theme, false, delay),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        textAlign: 'left',
        gap: 1,
        minHeight: { xs: 128, sm: 176 },
        p: { xs: 1.75, sm: 2.5 },
      })}
    >
      {art}
      {art && <Box aria-hidden sx={scrimSx} />}
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          color: alpha(giTokens.parchment, 0.6),
          '& .MuiSvgIcon-root': { fontSize: 18 },
        }}
      >
        {icon}
        <Typography
          sx={{
            fontSize: 12,
            fontWeight: 650,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
          }}
        >
          {label}
        </Typography>
      </Box>
      <Typography
        sx={{
          position: 'relative',
          fontSize: { xs: '2rem', sm: '2.75rem' },
          fontWeight: 650,
          letterSpacing: '-0.03em',
          lineHeight: 1,
          mt: 'auto',
        }}
      >
        {count}
      </Typography>
      <Box
        sx={{
          position: 'relative',
          display: { xs: 'none', sm: 'flex' },
          flexWrap: 'wrap',
          gap: 1.25,
          minHeight: 22,
          color: 'text.secondary',
        }}
      >
        {breakdown}
      </Box>
    </ButtonBase>
  )
}

/** Keeps a tile's text readable over its art, the art showing on the right */
const scrimSx = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  background: `linear-gradient(90deg, ${TILE} 0%, ${alpha(TILE, 0.9)} 30%, ${alpha(TILE, 0.35)} 62%, ${alpha(TILE, 0.1)} 100%)`,
} as const

function Breakdown({
  icon,
  children,
}: {
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        fontSize: '0.875rem',
        fontWeight: 600,
        '& svg, & img': { width: 16, height: 16 },
      }}
    >
      {icon}
      {children}
    </Box>
  )
}
