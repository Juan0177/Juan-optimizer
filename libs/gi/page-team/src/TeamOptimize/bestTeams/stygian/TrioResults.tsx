// juanlab: three teams for Stygian Onslaught, the results: a boss, its team and its time in each row

import { Fold } from '@genshin-optimizer/common/ui'
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianBossIcons } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { stygianBossName, stygianBossTitle } from '@genshin-optimizer/gi/ui'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import { Box, Button, Skeleton, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import { Suspense, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from '../../MemberAvatar'
import { DrawnCheck, ease } from '../../motion'
import {
  EmptyLine,
  hairline,
  insetSx,
  numSx,
  quickSx,
  tokens,
  type,
} from '../../ui'
import { BestTeamDetails } from '../BestTeamDetails'
import { characterName, OneLineName } from '../characterName'
import { DataChanged } from '../keptResult'
import { Mark, RotationMark, Warnings } from '../RowMarks'
import { SourceChip } from '../SourceChip'
import type { BestTeamRow } from '../searchRows'
import { BossTime, HpOverDpsTag } from './HpOverDpsTag'
import { timeText } from './timeText'
import type { TrioRow } from './types'

interface Props {
  /** A boss each, in the season's order */
  rows: readonly TrioRow[]
  total: number | undefined
  /** The search goes on: the rows are those found so far */
  running: boolean
  interrupted?: boolean
  budgetCut?: boolean
  /** Mains no team could be made for */
  without?: readonly CharacterKey[]
  /** The builds the teams were made from are no longer the same */
  changed?: boolean
  /** Saves the teams shown: gives their ids, in the rows' order; without it there is no Save */
  onSave?: () => Promise<string[]>
  /** The ids of the teams these rows were saved as before, in the rows' order */
  saved?: readonly string[]
  onOpenTeam?: (teamId: string) => void
}

/** (one per boss) */
const SKELETONS = [0, 1, 2]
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
  total,
  running,
  interrupted,
  budgetCut,
  without = [],
  changed = false,
  onSave,
  saved,
  onOpenTeam,
}: Props) {
  const { t } = useTranslation(['juanlab', 'charNames_gen'])
  const { gender } = useDBMeta()
  const saving = useSave(rows, onSave, saved)
  const shown = rows.filter((r) => r.row)
  const notes = running
    ? []
    : [
        interrupted && t('bestTeams.stygian.stopped'),
        budgetCut && t('bestTeams.stygian.budgetCut'),
        without.length > 0 &&
          t('bestTeams.stygian.without', {
            names: without.map((k) => characterName(t, k, gender)).join(', '),
          }),
      ].filter((note) => note !== false && note !== undefined)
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
        {/* (there from the start: a screen reader then says what the search ends with) */}
        <Box role="status" sx={{ ...type.label, ...numSx }}>
          {!running &&
            !!rows.length &&
            t('bestTeams.stygian.covered', {
              n: shown.length,
              of: rows.length,
            })}
        </Box>
      </Box>
      <div role="status">
        {!running && !rows.length && (
          <EmptyLine>
            {t(interrupted ? 'bestTeams.stoppedEarly' : 'bestTeams.noTeams')}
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
            const teamId = r.row && saving.ids?.[shown.indexOf(r)]
            return (
              <BossRow
                key={r.boss.id}
                shown={r}
                running={running}
                changed={changed}
                onOpen={
                  teamId && onOpenTeam ? () => onOpenTeam(teamId) : undefined
                }
              />
            )
          })}
        </Box>
      )}
      {!!shown.length && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: 2,
            rowGap: 1,
            mt: 1.25,
          }}
        >
          <Total rows={rows} total={total} />
          {onSave && (
            <SaveAll
              teams={shown}
              running={running}
              changed={changed}
              saving={saving}
            />
          )}
        </Box>
      )}
      {[t('bestTeams.stygian.notGuaranteed'), ...notes].map((note) => (
        <Typography key={note} sx={{ ...type.label, mt: 1 }}>
          {note}
        </Typography>
      ))}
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
  changed,
  onOpen,
}: {
  shown: TrioRow
  running: boolean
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
            {t(
              running
                ? 'bestTeams.stygian.searching'
                : 'bestTeams.stygian.noTeam'
            )}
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

function BossIcon({ id }: { id: number }) {
  const src = stygianBossIcons[id]
  return (
    <Box
      sx={{
        gridArea: 'icon',
        width: 40,
        height: 40,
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
function Certainty({ settled }: { settled: boolean }) {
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

/** Beside the name; on a phone, where the name needs the room, on the portrait's corner */
const constellationSx = {
  flexShrink: 0,
  fontSize: { xs: 10.5, sm: 12 },
  fontWeight: 700,
  lineHeight: { xs: '15px', sm: 'inherit' },
  color: 'primary.main',
  ...numSx,
  position: { xs: 'absolute', sm: 'static' },
  top: 21,
  left: 'calc(50% + 6px)',
  ml: { xs: 0, sm: 0.75 },
  px: { xs: 0.5, sm: 0 },
  borderRadius: 0.75,
  bgcolor: { xs: tokens.raised, sm: 'transparent' },
} as const

/** As in a row of "One team" (`BestTeamRowItem`) */
function Member({
  characterKey,
  name,
  row: { sources, result },
  changed,
}: {
  characterKey: CharacterKey
  name: string
  row: BestTeamRow
  changed: boolean
}) {
  const { t } = useTranslation('juanlab')
  const source = sources[characterKey]
  const constellation = result.constellations[characterKey]
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: 'center',
        gap: { xs: 0.375, sm: 0.875 },
        minWidth: 0,
      }}
    >
      <MemberAvatar characterKey={characterKey} size={34} />
      <Box
        sx={{
          minWidth: 0,
          maxWidth: '100%',
          textAlign: { xs: 'center', sm: 'left' },
        }}
      >
        <Typography
          component="div"
          sx={{
            display: 'flex',
            justifyContent: { xs: 'center', sm: 'flex-start' },
            fontSize: { xs: 12, sm: 13.5 },
            fontWeight: 600,
            lineHeight: 1.35,
          }}
        >
          <OneLineName characterKey={characterKey} name={name} />
          {constellation !== undefined && (
            <Box
              component="span"
              title={`${t('bestTeams.constellation')} ${constellation}`}
              sx={constellationSx}
            >
              {`C${constellation}`}
            </Box>
          )}
        </Typography>
        {source && (
          <SourceChip
            own={source.kind === 'own'}
            changed={changed}
            rolls={source.kind === 'tc' ? source : undefined}
          />
        )}
      </Box>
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

/* ---------- the three together ---------- */

/** The sum of the times, when every boss has one: labelled as the least certain of them */
function Total({
  rows,
  total,
}: {
  rows: readonly TrioRow[]
  total: number | undefined
}) {
  const { t } = useTranslation('juanlab')
  const text = timeText(total)
  if (text === '—' || rows.some((r) => !r.row || timeText(r.seconds) === '—'))
    return null
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1,
        rowGap: 0.5,
        ...numSx,
      }}
    >
      <Typography component="span" sx={type.label}>
        {t('bestTeams.stygian.total')}
      </Typography>
      <Typography component="span" sx={type.stat}>
        {text}
      </Typography>
      <HpOverDpsTag bossIds={rows.map((r) => r.boss.id)} />
      {rows.some((r) => !r.settled) && <Certainty settled={false} />}
    </Box>
  )
}

/** Of the rows it was made with, and no others: a new search's teams are not saved yet */
interface Save {
  teams: (BestTeamRow | undefined)[]
  state: 'saving' | 'saved' | 'failed'
  ids?: readonly string[]
}

function useSave(
  rows: readonly TrioRow[],
  onSave: Props['onSave'],
  before: Props['saved']
) {
  const [last, setLast] = useState<Save>()
  const current =
    last?.teams.length === rows.length &&
    last.teams.every((team, i) => team === rows[i]!.row)
      ? last
      : undefined
  const save = async () => {
    if (!onSave) return
    const teams = rows.map((r) => r.row)
    const end = (state: Save['state'], ids?: readonly string[]) =>
      setLast((s) => (s?.teams === teams ? { teams, state, ids } : s))
    setLast({ teams, state: 'saving' })
    try {
      end('saved', await onSave())
    } catch (e) {
      if (!(e instanceof DataChanged)) console.error(e)
      end('failed')
    }
  }
  return {
    save,
    state: before?.length ? 'saved' : current?.state,
    ids: before?.length ? before : current?.ids,
  }
}

/** All the teams shown, once, when each is settled; else it says why not, in words */
function SaveAll({
  teams,
  running,
  changed,
  saving: { save, state },
}: {
  teams: readonly TrioRow[]
  running: boolean
  changed: boolean
  saving: ReturnType<typeof useSave>
}) {
  const { t } = useTranslation('juanlab')
  const whyId = useId()
  const saved = state === 'saved'
  const why = saved
    ? undefined
    : running
      ? t('bestTeams.stygian.saveRunning')
      : changed
        ? t('bestTeams.saveStale')
        : teams.some((r) => !r.settled)
          ? t('bestTeams.stygian.saveEstimate')
          : undefined
  // (never `disabled`: it may have the focus)
  const off = !!why || saved || state === 'saving'
  return (
    <Box
      sx={{
        ml: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'flex-end',
        columnGap: 1.25,
        rowGap: 0.5,
      }}
    >
      {why && (
        <Typography id={whyId} component="span" sx={type.label}>
          {why}
        </Typography>
      )}
      {state === 'failed' && !why && (
        <Typography
          role="alert"
          component="span"
          sx={{ ...type.label, color: 'error.main' }}
        >
          {t('bestTeams.stygian.saveFailed')}
        </Typography>
      )}
      <span role="status" style={visuallyHidden}>
        {saved && t('bestTeams.stygian.savedTeams')}
      </span>
      <Button
        variant="contained"
        color="secondary"
        aria-disabled={off || undefined}
        aria-describedby={why ? whyId : undefined}
        startIcon={saved ? <DrawnCheck /> : undefined}
        onClick={() => {
          if (!off) void save()
        }}
        sx={{ ...quickSx, ...(off && { opacity: 0.5, cursor: 'default' }) }}
      >
        {saved
          ? t('bestTeams.saved')
          : teams.length === 1
            ? t('bestTeams.stygian.saveOne')
            : t('bestTeams.stygian.save', { n: teams.length })}
      </Button>
    </Box>
  )
}
