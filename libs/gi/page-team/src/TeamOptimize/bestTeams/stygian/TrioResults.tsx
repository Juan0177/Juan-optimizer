// juanlab: three teams for Stygian Onslaught, the results: a boss, its team and its time in each row

import { Fold } from '@genshin-optimizer/common/ui'
import type {
  StygianBoss,
  StygianDifficultyKey,
} from '@genshin-optimizer/engine/fight'
import { stygianBossIcons } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { stygianBossName, stygianBossTitle } from '@genshin-optimizer/gi/ui'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import { Box, Button, Skeleton, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from '../../MemberAvatar'
import { ease } from '../../motion'
import { EmptyLine, hairline, insetSx, numSx, tokens, type } from '../../ui'
import { BestTeamDetails } from '../BestTeamDetails'
import { Member } from '../BestTeamRowItem'
import { characterName } from '../characterName'
import {
  FirstRotationMark,
  Mark,
  RotationMark,
  SkippedBurstMarks,
  Warnings,
} from '../RowMarks'
import { difficultyName } from './difficultyName'
import { BossTime, HpOverDpsTag } from './HpOverDpsTag'
import type { TrioRow } from './types'

interface Props {
  /** A boss each, in the season's order */
  rows: readonly TrioRow[]
  /** The search goes on: the rows are those found so far */
  running: boolean
  interrupted?: boolean
  budgetCut?: boolean
  /** The teams it tried that gave a figure (against some boss: not always against each) */
  tried?: number
  /** The one they were made for, once found: maybe no longer the one chosen */
  difficulty?: StygianDifficultyKey
  /** Mains no team could be made for */
  without?: readonly CharacterKey[]
  /** Made with another choice than the one shown now, or from data changed since */
  stale?: boolean
  /** Their bosses are another season's */
  otherSeason?: boolean
  /** The builds the teams were made from are no longer the same */
  changed?: boolean
  /** The teams these very `rows` were saved as (`useSave`): one per row with a team, in their order */
  ids?: readonly string[]
  onOpenTeam?: (teamId: string) => void
  /** The control to share them, once found */
  share?: ReactNode
}

/** (one per boss) */
const SKELETONS = [0, 1, 2]
const noteSx = { ...type.label, mt: 1 }
/** As tall as most rows, so that little moves as they come */
const ROW = { xs: 243, sm: 150 }

export function TrioResults(props: Props) {
  return (
    // (the names of bosses and weapons may still be loading: the dialog around must not go)
    <Suspense fallback={<RowSkeletons />}>
      <Results {...props} />
    </Suspense>
  )
}

function Results({
  rows,
  running,
  interrupted,
  budgetCut,
  tried = 0,
  difficulty,
  without = [],
  stale = false,
  otherSeason = false,
  changed = false,
  ids,
  onOpenTeam,
  share,
}: Props) {
  const { t } = useTranslation(['juanlab', 'charNames_gen', 'page_team'])
  const { gender } = useDBMeta()
  const shown = rows.filter((r) => r.row)
  const notes = running
    ? []
    : [
        interrupted && t('bestTeams.stygian.stopped'),
        budgetCut && t('bestTeams.stygian.budgetCut', { n: tried }),
        without.length > 0 &&
          t('bestTeams.stygian.without', {
            names: without.map((k) => characterName(t, k, gender)).join(', '),
          }),
      ].filter((note) => note !== false && note !== undefined)
  // (rows come with the first team tried. One that beats a boss may be missing from its row: it can
  // share characters or gear with the other teams)
  const noTeam = shown.length
    ? 'bestTeams.stygian.noTeamLeft'
    : 'bestTeams.stygian.noTeamTried'
  return (
    <Box component="section" aria-label={t('bestTeams.stygian.results')}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.25,
          minHeight: 28,
          mb: 0.75,
        }}
      >
        <Typography component="h3" sx={type.title}>
          {t('bestTeams.stygian.results')}
        </Typography>
        {difficulty && (
          <Typography component="span" sx={{ ...type.label, ...numSx }}>
            {difficultyName(t, difficulty)}
          </Typography>
        )}
        {/* (there from the start: a screen reader then says what the search ends with) */}
        <Box role="status" sx={{ ...type.label, ...numSx }}>
          {!running &&
            !!rows.length &&
            t('bestTeams.stygian.covered', {
              n: shown.length,
              of: rows.length,
            })}
        </Box>
        {otherSeason && (
          <Mark tone="warning">{t('bestTeams.stygian.otherSeason')}</Mark>
        )}
        {stale && (
          <Mark tone="warning" icon={<ReplayRoundedIcon />}>
            {t('bestTeams.stale')}
          </Mark>
        )}
        {share && <Box sx={{ ml: 'auto' }}>{share}</Box>}
      </Box>
      <div role="status">
        {!running && !rows.length && (
          <EmptyLine>
            {t(
              interrupted
                ? 'bestTeams.stoppedEarly'
                : budgetCut
                  ? 'bestTeams.stygian.noTeamCut'
                  : 'bestTeams.noTeams'
            )}
          </EmptyLine>
        )}
      </div>
      {running && !rows.length && <RowSkeletons />}
      {!!rows.length && (
        <Box
          component="ul"
          sx={{ ...insetSx, m: 0, p: 0, listStyle: 'none', overflow: 'hidden' }}
        >
          {rows.map((r) => {
            const teamId = r.row && ids?.[shown.indexOf(r)]
            return (
              <BossRow
                key={r.boss.id}
                shown={r}
                running={running}
                noTeam={t(noTeam, { n: tried })}
                changed={changed}
                onOpen={
                  teamId && onOpenTeam ? () => onOpenTeam(teamId) : undefined
                }
              />
            )
          })}
        </Box>
      )}
      <Typography sx={noteSx}>
        {t('bestTeams.stygian.notGuaranteed')}
      </Typography>
      {/* (there from the start too: said once, when the search ends) */}
      <div role="status">
        {notes.map((note) => (
          <Typography key={note} sx={noteSx}>
            {note}
          </Typography>
        ))}
      </div>
    </Box>
  )
}

function RowSkeletons() {
  return (
    <Box aria-hidden sx={{ ...insetSx, overflow: 'hidden' }}>
      {SKELETONS.map((i) => (
        <Box
          key={i}
          sx={{
            '& + &': { borderTop: hairline },
            boxSizing: 'border-box',
            height: ROW,
            px: { xs: 1.25, sm: 1.5 },
            py: 1.25,
          }}
        >
          <Skeleton variant="rounded" height="100%" />
        </Box>
      ))}
    </Box>
  )
}

/* ---------- a boss ---------- */

const rowSx = {
  // (`& + &` would miss a row with no team after one with: their styles differ)
  'li + &': { borderTop: hairline },
  boxSizing: 'border-box',
  px: { xs: 1.25, sm: 1.5 },
  py: 1.25,
  display: 'grid',
  alignItems: 'center',
  columnGap: 1.25,
  rowGap: 1,
  gridTemplateColumns: {
    xs: '40px minmax(0, 1fr)',
    sm: '40px minmax(0, 1fr) auto',
  },
  gridTemplateAreas: {
    xs: '"icon boss" "figures figures" "members members" "marks marks"',
    sm: '"icon boss figures" ". members members" ". marks marks"',
  },
} as const
/** One without a team: its boss, and a line that says so */
const emptySx = {
  gridTemplateAreas: { xs: '"icon boss"', sm: '"icon boss ."' },
}
/** Under the boss's name */
const underSx = { gridColumn: { xs: '1 / -1', sm: '2 / -1' }, minWidth: 0 }

function BossRow({
  shown: { boss, row, seconds, settled, unowned, alternatives },
  running,
  noTeam,
  changed,
  onOpen,
}: {
  shown: TrioRow
  running: boolean
  /** What to say once the search has ended without a team for it */
  noTeam: string
  changed: boolean
  onOpen?: () => void
}) {
  const { t } = useTranslation([
    'juanlab',
    'charNames_gen',
    'weaponNames_gen',
    'stygian',
  ])
  const { gender } = useDBMeta()
  const nameId = useId()
  const [open, setOpen] = useState(false)
  const nameOf = (k: CharacterKey) => characterName(t, k, gender)
  return (
    <Box
      component="li"
      sx={{
        ...rowSx,
        ...(!row && emptySx),
        // (a team still to come has its room)
        ...((row || running) && { minHeight: ROW, alignContent: 'start' }),
      }}
    >
      <BossIcon id={boss.id} />
      <BossName boss={boss} id={nameId} />
      {!row ? (
        <Box
          sx={{
            ...underSx,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 1,
            rowGap: 0.5,
          }}
        >
          <Typography sx={{ ...type.label, fontSize: 13.5 }}>
            {running ? t('bestTeams.stygian.searching') : noTeam}
          </Typography>
          <HpOverDpsTag bossIds={[boss.id]} />
        </Box>
      ) : (
        <>
          <BossTime
            boss={boss}
            seconds={seconds}
            sx={{ gridArea: 'figures', justifySelf: { sm: 'end' } }}
          />
          <Box
            sx={{
              gridArea: 'members',
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: { xs: 0.5, sm: 1 },
            }}
          >
            {row.members.map((k) => (
              <Member
                key={k}
                characterKey={k}
                name={nameOf(k)}
                row={row}
                changed={changed}
              />
            ))}
          </Box>
          <Marks sx={{ gridArea: 'marks' }}>
            <Certainty settled={settled} />
            <RotationMark row={row} nameOf={nameOf} />
            <FirstRotationMark row={row} nameOf={nameOf} />
            <SkippedBurstMarks row={row} nameOf={nameOf} />
            <Warnings row={row} nameOf={nameOf} />
            {unowned.map((k) => {
              const weapon = row.result.builds[k]?.weapon.key
              return (
                <Mark key={k} tone="warning" icon={<WarningAmberRoundedIcon />}>
                  {t('bestTeams.stygian.unowned', {
                    name: nameOf(k),
                    weapon: weapon
                      ? t(`weaponNames_gen:${weapon}`, weapon)
                      : '–',
                  })}
                </Mark>
              )
            })}
            <Box
              sx={{
                ml: 'auto',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'flex-end',
                gap: 0.75,
              }}
            >
              {onOpen && (
                <Button
                  size="small"
                  variant="contained"
                  color="secondary"
                  aria-describedby={nameId}
                  onClick={onOpen}
                >
                  {t('bestTeams.stygian.openTeam')}
                </Button>
              )}
              <Button
                size="small"
                color="inherit"
                aria-expanded={open}
                aria-describedby={nameId}
                onClick={() => setOpen((o) => !o)}
                endIcon={
                  <ExpandMoreIcon
                    sx={{
                      transition: `transform .24s ${ease.spring}`,
                      transform: open ? 'rotate(180deg)' : 'none',
                    }}
                  />
                }
              >
                {t('bestTeams.details')}
              </Button>
            </Box>
          </Marks>
          <Fold
            in={open}
            unmountOnExit
            loading={<Skeleton variant="rounded" height={160} />}
            sx={underSx}
          >
            <BestTeamDetails row={row} openTeamId="" changed={changed} />
            {!!alternatives.length && (
              <Alternatives
                boss={boss}
                alternatives={alternatives}
                nameOf={nameOf}
              />
            )}
          </Fold>
        </>
      )}
    </Box>
  )
}

export function BossIcon({ id, size = 40 }: { id: number; size?: number }) {
  const src = stygianBossIcons[id]
  return (
    <Box
      sx={{
        gridArea: 'icon',
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: tokens.radius.control,
        overflow: 'hidden',
        bgcolor: tokens.raised,
      }}
    >
      {src && (
        <Box
          component="img"
          src={src}
          alt=""
          aria-hidden
          sx={{ width: '100%', height: '100%', display: 'block' }}
        />
      )}
    </Box>
  )
}

/** The boss's own name, its stage's under it */
function BossName({ boss, id }: { boss: StygianBoss; id: string }) {
  const { t } = useTranslation('stygian')
  const { name, stage } = stygianBossTitle(t, boss.id)
  return (
    <Box sx={{ gridArea: 'boss', minWidth: 0 }}>
      <Typography
        id={id}
        component="h4"
        title={stygianBossName(t, boss.id)}
        sx={{ fontSize: 14.5, fontWeight: 650, lineHeight: 1.3 }}
      >
        {name}
      </Typography>
      {stage && (
        <Typography noWrap sx={{ ...type.label, fontSize: 12 }}>
          {stage}
        </Typography>
      )}
    </Box>
  )
}

/** Whether a time is a full run's against that boss, in words */
export function Certainty({ settled }: { settled: boolean }) {
  const { t } = useTranslation('juanlab')
  return (
    <Mark tone={settled ? 'plain' : 'adapted'}>
      {t(settled ? 'bestTeams.stygian.full' : 'bestTeams.stygian.estimate')}
    </Mark>
  )
}

function Marks({ children, sx }: { children: ReactNode; sx?: object }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.25,
        rowGap: 0.75,
        minWidth: 0,
        ...sx,
      }}
    >
      {children}
    </Box>
  )
}

/** Other teams for the boss that go with the two shown for the others: never settled against it */
function Alternatives({
  boss,
  alternatives,
  nameOf,
}: {
  boss: StygianBoss
  alternatives: TrioRow['alternatives']
  nameOf: (k: CharacterKey) => string
}) {
  const { t } = useTranslation('juanlab')
  const titleId = useId()
  return (
    <Box sx={{ borderTop: hairline, pt: 1.25, mt: 0.75 }}>
      <Typography id={titleId} component="h5" sx={type.label}>
        {t('bestTeams.stygian.alternatives')}
      </Typography>
      <Box
        component="ul"
        aria-labelledby={titleId}
        sx={{ m: 0, p: 0, listStyle: 'none' }}
      >
        {alternatives.map(({ team, row, seconds }) => (
          <Box
            component="li"
            key={team.id}
            sx={{ '& + &': { borderTop: hairline }, py: 1 }}
          >
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                columnGap: 1.25,
                rowGap: 0.5,
              }}
            >
              <Box sx={{ display: 'flex', gap: 0.5 }}>
                {row.members.map((k) => (
                  <MemberAvatar key={k} characterKey={k} size={24} />
                ))}
              </Box>
              <Typography sx={{ fontSize: 13, fontWeight: 600, minWidth: 0 }}>
                {row.members.map(nameOf).join(' · ')}
              </Typography>
              <BossTime
                dense
                boss={boss}
                seconds={seconds}
                sx={{ ml: { sm: 'auto' } }}
              />
            </Box>
            <Marks sx={{ mt: 0.5 }}>
              <Certainty settled={false} />
              <RotationMark row={row} nameOf={nameOf} />
              <FirstRotationMark row={row} nameOf={nameOf} />
              <SkippedBurstMarks row={row} nameOf={nameOf} />
              <Warnings row={row} nameOf={nameOf} />
              {team.unowned && (
                <Mark tone="warning" icon={<WarningAmberRoundedIcon />}>
                  {t('bestTeams.stygian.unownedAny')}
                </Mark>
              )}
            </Marks>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
