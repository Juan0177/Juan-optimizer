import {
  useDataManagerKeys,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { lazyPart } from '@genshin-optimizer/common/react-util'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { preloadNamespaces } from '@genshin-optimizer/gi/i18n'
import { Box, Skeleton } from '@mui/material'
import { Suspense, useMemo } from 'react'
import GettingStartedCard from './GettingStartedCard'
import InventoryCard, { tileArtAhead } from './InventoryCard'
import WhatsNewCard from './WhatsNewCard'

// (its pictures and team cards are only needed once there is a team: a first visit waits for none)
const RecentTeams = lazyPart(() =>
  import('./RecentTeams.js').then((m) => ({ default: m.RecentTeams }))
)
/** For a visitor who has data here: they load while the data does, not after it */
export function preloadRecentTeams() {
  RecentTeams.preload().catch(() => undefined)
  preloadNamespaces([
    'page_team',
    'page_teams',
    'charNames_gen',
    'elementalResonance_gen',
  ])
}

/**
 * What Home shows once there are data. A tab left open for long may get its first ones when the site
 * no longer has the scripts of its build.
 */
export const homeParts = {
  ahead: () => Promise.all([RecentTeams.ahead(), tileArtAhead()]),
}

/** The latest team, then the ones before it */
const SHOWN = 5

/**
 * Home: the first steps while there are some to take, then back to the team worked on last, what
 * the inventory holds, and what the latest release brought.
 */
export default function PageHome() {
  const teamIds = useRecentTeams()
  if (teamIds.length) preloadRecentTeams()
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: { xs: 3, md: 4 },
        pt: { xs: 1, md: 2.5 },
        pb: 4,
      }}
    >
      <GettingStartedCard />
      {!!teamIds.length && (
        <Suspense fallback={<Loading others={teamIds.length - 1} />}>
          <RecentTeams teamIds={teamIds} />
        </Suspense>
      )}
      <Box
        sx={{
          display: 'grid',
          gap: { xs: 3, md: 3 },
          gridTemplateColumns: 'minmax(0, 1fr)',
          '&:has(> :nth-of-type(2))': {
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              md: 'repeat(2, minmax(0, 1fr))',
            },
          },
        }}
      >
        <InventoryCard />
        <WhatsNewCard />
      </Box>
    </Box>
  )
}

/** The room the recent teams take, while their pictures' code loads */
function Loading({ others }: { others: number }) {
  return (
    <Box sx={{ containerType: 'inline-size', pt: 5 }}>
      <Skeleton
        variant="rounded"
        sx={{
          borderRadius: '12px',
          height: { xs: 285, sm: 289, md: 268, lg: 308 },
        }}
      />
      {others > 0 && (
        <Box
          sx={{
            mt: 1.5,
            display: 'grid',
            gap: 1.5,
            '--line': '82px',
            '@container (min-width: 521px)': { '--line': '62.5px' },
            '@container (min-width: 880px)': {
              '--line': '82px',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            },
            '@container (min-width: 1054px)': { '--line': '62.5px' },
          }}
        >
          {Array.from({ length: others }, (_, i) => (
            <Skeleton
              key={i}
              variant="rounded"
              sx={{ borderRadius: '12px', height: 'var(--line)' }}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

/** The teams with someone in them, the one edited last first (a KQM version is in its team's) */
function useRecentTeams() {
  const database = useDatabase()
  const teamIds = useDataManagerKeys(database.teams)
  // (values: an edited team comes first at once)
  const teams = useDataManagerValues(database.teams)
  return useMemo(
    () =>
      teams &&
      teamIds
        .flatMap((id) => {
          const team = database.teams.get(id)
          return team &&
            !team.versionOf &&
            team.loadoutData.some((datum) => datum?.teamCharId)
            ? [{ id, lastEdit: team.lastEdit }]
            : []
        })
        .sort((a, b) => b.lastEdit - a.lastEdit)
        .slice(0, SHOWN)
        .map(({ id }) => id),
    [database, teamIds, teams]
  )
}
