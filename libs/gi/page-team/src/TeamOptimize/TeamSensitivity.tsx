import { section } from '@genshin-optimizer/common/react-util'
import { InfoTooltipInline, useTips } from '@genshin-optimizer/common/ui'
import type {
  KqmResult,
  SensitivityArgs,
  SensitivityJob,
  SensitivityRow,
  SensitivityTotals,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  backgroundSensitivity,
  KQM_LEVEL,
  kqmMemberLevel,
  sensitivityJobs,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  SensitivityTalent,
  TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  hash53,
  sensitivityLevels,
  sensitivitySubstats,
  sensitivityTalents,
} from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { memberCharacter, teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  KqmStandardKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import { allKqmStandardKeys } from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptSavedSensitivity } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { bentoTileSx, CharacterName, TILE } from '@genshin-optimizer/gi/ui'
import type { Theme } from '@mui/material'
import { alpha, Box, ButtonBase, Skeleton, Typography } from '@mui/material'
import type { SystemStyleObject } from '@mui/system'
import type { ReactNode } from 'react'
import { Fragment, memo, useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { whenIdle } from '../whenIdle'
import { formatRateFull } from './format'
import { kqmStandardShort } from './KqmStandard'
import { MemberAvatar } from './MemberAvatar'
import { bloomInSx, finePointer } from './motion'
import {
  focusSx,
  hairline,
  numSx,
  quickSx,
  smallLabelSx,
  tokens,
  type,
} from './ui'

type RowId = SensitivityRow
/**
 * Per member (and `team`: everyone together) and row: the team's damage change (0.0105 for
 * +1.05%); null when it cannot be
 */
type Cells = Partial<
  Record<CharacterKey | 'team', Partial<Record<RowId, number | null>>>
>
interface Sensitivity {
  cells: Cells
  done: boolean
}

/**
 * Per result (team build) shown: its cells as far as they are computed, so that they are there at
 * once when it is shown again (another tab, another page), and a computation stopped half way goes
 * on from where it was. Also saved with the team's last result (KQM's: its run's own builds), for
 * after a reload.
 */
const cache = new WeakMap<object, { key: string; value: Sensitivity }>()

/**
 * The levels offered: 90 while a member is below it (KQM's builds are at 90 or more: only the
 * levels above the lowest one's)
 */
export const levelsFor = (kqm: boolean, levels: readonly number[]) =>
  sensitivityLevels.filter((level) =>
    kqm
      ? level > Math.max(KQM_LEVEL, Math.min(...levels))
      : level !== KQM_LEVEL || levels.some((l) => l < KQM_LEVEL)
  )

/** How far up the standards a member's artifacts are (Custom: none of them, any changes it) */
const standardRank = (standard: KqmStandard | undefined) =>
  typeof standard === 'object' || typeof standard === 'number'
    ? -1
    : allKqmStandardKeys.indexOf(standard ?? 'kqms')

/**
 * The artifact standards offered for KQM's builds: those above the lowest one of a member's
 * (Custom's: from Good up). Each with the members it changes, one at a time (`each`), and those
 * who go up to it at once (`all`: not Custom, which can be worth more)
 */
export function standardsFor(standards: readonly (KqmStandard | undefined)[]) {
  const ranks = standards.map(standardRank)
  const lowest = Math.min(
    ...ranks.map((rank) => (rank < 0 ? standardRank('kqms') : rank))
  )
  return allKqmStandardKeys.slice(lowest + 1).map((standard) => {
    const each = ranks.flatMap((rank, i) =>
      rank < standardRank(standard) ? [i] : []
    )
    return { standard, each, all: each.filter((i) => ranks[i] >= 0) }
  })
}

/** A member's level, as its build has it (`kqm`: KQM's, the run's settings) */
const levelOfMember = (
  database: ReturnType<typeof useDatabase>,
  member: TeamOptMember,
  kqm?: TeamOpt
) =>
  kqm
    ? kqmMemberLevel(member.characterKey, kqm.kqm)
    : (memberCharacter(database, member)?.level ?? KQM_LEVEL)

/**
 * What each change to each member is worth to the team (see `teamSensitivity`, and
 * `kqmTeamSensitivity` for KQM's builds): computed after the result arrives, one change at a time
 * in a worker (else while the page is idle), so the cells fill in as they come. For the result as
 * it was found (`teamOpt`: the run's settings); kept with it (see `cache`) and in the saved result
 * (`savedAt`: which one; `index`: which of its team builds).
 */
function useTeamSensitivity(
  teamId: string,
  teamOpt: TeamOpt,
  result: TeamOptResult | { kqm: KqmResult },
  savedAt: number | undefined,
  index: number
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const kqm = 'kqm' in result ? result.kqm : undefined
  // (its builds: the same while the run's other builds come in, which give a new result each)
  const subject: object = kqm ?? (result as TeamOptResult).builds
  // what the cells depend on besides the result (a KQM run's settings are its own, and its played
  // attacks, every candidate's buffs on them, can be megabytes); hashed: it is saved with the result
  const key = useMemo(
    () =>
      kqm
        ? 'kqm'
        : hash53(
            JSON.stringify([
              teamOpt.attacks,
              teamOpt.onField ?? '',
              teamOpt.bonusStats ?? {},
              teamOpt.assumeMaxMain,
            ])
          ),
    [
      kqm,
      teamOpt.attacks,
      teamOpt.onField,
      teamOpt.bonusStats,
      teamOpt.assumeMaxMain,
    ]
  )
  /** What is known for this result: of this visit, else the saved result's */
  const known = (): Sensitivity | undefined => {
    const hit = cache.get(subject)
    if (hit?.key === key) return hit.value
    let saved: TeamOptSavedSensitivity | undefined
    if (savedAt !== undefined && kqm) {
      const run = database.teamKqmResults.get().runs[teamId]
      if (run?.savedAt === savedAt) saved = run.sensitivity
    } else if (savedAt !== undefined) {
      const run = database.teamOptResults.get().runs[teamId]
      if (run?.savedAt === savedAt) saved = run.sensitivity?.[index]
    }
    if (saved?.key !== key) return undefined
    const value = { cells: saved.cells as Cells, done: saved.done }
    cache.set(subject, { key, value })
    return value
  }
  const [value, setValue] = useState<Sensitivity>(
    () => known() ?? { cells: {}, done: false }
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the parts of `teamOpt` read
  useEffect(() => {
    const start = known()
    let cancelled = false
    let cancel = () => undefined as void
    // (on from what is known: the cells computed before stay)
    const cells: Cells = structuredClone(start?.cells ?? {})
    let computed = false
    const save = (done: boolean) => {
      if (savedAt === undefined || !computed) return
      const value = {
        key,
        cells: cells as Record<string, Record<string, number | null>>,
        done,
      }
      if (kqm) database.teamKqmResults.setSensitivity(teamId, savedAt, value)
      else database.teamOptResults.setSensitivity(teamId, savedAt, index, value)
    }
    let base: number | undefined
    const has = (member: CharacterKey | 'team', row: RowId) =>
      cells[member]?.[row] !== undefined
    const apply = (job: SensitivityJob, totals: SensitivityTotals) => {
      const rows: RowId[] =
        'substats' in job
          ? job.substats.map((key) => `sub:${key}` as const)
          : 'talent' in job
            ? [
                `talent:${job.talent}`,
                `talentLast:${job.talent}`,
                `talentLevel:${job.talent}`,
              ]
            : 'standard' in job
              ? [`standard:${job.standard}`]
              : [`level:${job.level}`]
      const of =
        'member' in job
          ? job.member
          : job.members.length > 1
            ? 'team'
            : job.members[0]
      const row = { ...cells[of] }
      for (const id of rows) {
        const total = totals[id]
        // (a talent's last level: what it adds over the level below; its level: as it is)
        row[id] =
          total === undefined || !base
            ? null
            : id.startsWith('talentLevel:')
              ? total
              : !id.startsWith('talentLast:')
                ? total / base - 1
                : total
                  ? base / total - 1
                  : null
      }
      cells[of] = row
      computed = true
    }
    const teamMembers = teamOptMembers(database, teamId)
    const members = teamMembers.map((m) => m.characterKey)
    const levels = teamMembers.map((m) =>
      levelOfMember(database, m, kqm ? teamOpt : undefined)
    )
    // the cells still to compute: KQM's rolls one at a time (each evaluates the team's formula),
    // the inventory's together (one compiled problem for them)
    const jobs: SensitivityJob[] = [
      ...members.flatMap((member) => {
        const keys = sensitivitySubstats.filter(
          (key) => !has(member, `sub:${key}`)
        )
        const groups = kqm
          ? keys.map((key) => [key])
          : keys.length
            ? [keys]
            : []
        return groups.map((substats) => ({ member, substats }))
      }),
      ...members.flatMap((member) =>
        sensitivityTalents
          .filter(
            (talent) =>
              !has(member, `talent:${talent}`) ||
              (cells[member]?.[`talent:${talent}`] === null &&
                (!has(member, `talentLast:${talent}`) ||
                  !has(member, `talentLevel:${talent}`)))
          )
          .map((talent) => ({ member, talent }))
      ),
      ...members.flatMap((member) =>
        levelsFor(!!kqm, levels)
          .filter((level) => !has(member, `level:${level}`))
          .map((level) => ({ member, level }))
      ),
      ...(kqm
        ? standardsFor(members.map((m) => kqm.builds[m]?.standard)).flatMap(
            ({ standard, each, all }) =>
              [...each.map((i) => [i]), ...(all.length > 1 ? [all] : [])]
                .map((of) => ({ members: of.map((i) => members[i]), standard }))
                .filter(
                  ({ members: of }) =>
                    !has(of.length > 1 ? 'team' : of[0], `standard:${standard}`)
                )
          )
        : []),
    ]
    const args: SensitivityArgs = {
      teamId,
      gender,
      teamOpt,
      subject: kqm ? { kqm } : { result: result as TeamOptResult },
    }
    let next = 0
    const publish = (done: boolean) => {
      const value = { cells: { ...cells }, done }
      cache.set(subject, { key, value })
      if (done) save(true)
      setValue(value)
    }
    /** The jobs left, on the page: one at a time while it is idle */
    const onPage = () => {
      let table: ReturnType<typeof sensitivityJobs> | undefined
      const step = async () => {
        if (cancelled) return
        if (!table) {
          table = sensitivityJobs(database, args)
          base = table.base
        } else {
          const job = jobs[next]
          const totals = await table.run(job)
          if (cancelled) return
          next++
          apply(job, totals)
        }
        const done = next >= jobs.length
        publish(done)
        if (!done) cancel = whenIdle(step, 400)
      }
      cancel = whenIdle(step, 400)
    }
    if (!jobs.length) {
      if (start?.done) setValue(start)
      else publish(true)
      return undefined
    }
    setValue({ cells: { ...cells }, done: false })
    const stop = backgroundSensitivity(database, args, jobs, {
      base: (total) => {
        base = total
      },
      job: (index, totals) => {
        next = index + 1
        apply(jobs[index], totals)
        publish(false)
      },
      end: (error) => {
        if (cancelled) return
        if (error === undefined) return publish(true)
        console.error(error)
        onPage()
      },
    })
    if (stop) cancel = stop
    else onPage()
    return () => {
      cancelled = true
      cancel()
      // (stopped half way: what is computed is saved, and goes on from there next time)
      if (next < jobs.length) save(false)
    }
  }, [database, teamId, gender, key, subject, savedAt, index])
  return value
}

const percentKeys = ['hp_', 'atk_', 'def_']
const formatChange = (value: number) =>
  `${value < -0.00005 ? '−' : ''}${Math.abs(value * 100).toFixed(2)}%`

/**
 * Below the result: what one more substat roll, talent level or level on each member would add to
 * the team's damage, against the result (same rotation, buffs, builds and weapons). For KQM's
 * builds (`result.kqm`): a roll is a KQM Standard roll on them, at KQM's talents and level.
 */
export const TeamSensitivity = section(function TeamSensitivity({
  teamId,
  members,
  teamOpt,
  result,
  rotationTime,
  savedAt,
  index,
}: {
  teamId: string
  members: TeamOptMember[]
  /** (the members' levels are read with it) */
  teamData: TeamData | undefined
  /** The settings the result was found with */
  teamOpt: TeamOpt
  result: TeamOptResult | { kqm: KqmResult }
  /** The result's rotation length: its damage is told per second with it */
  rotationTime: number | undefined
  /** When the result was found (which saved result it is) */
  savedAt?: number
  /** Which of the result's team builds it is (0: the best) */
  index: number
}) {
  const { t } = useTranslation(['page_team', 'statKey_gen'])
  const { gender } = useDBMeta()
  const database = useDatabase()
  const kqm = 'kqm' in result
  const { total } = ('kqm' in result ? result.kqm : result).after
  const levels = members.map((m) =>
    levelOfMember(database, m, kqm ? teamOpt : undefined)
  )
  const { cells, done } = useTeamSensitivity(
    teamId,
    teamOpt,
    result,
    savedAt,
    index
  )

  const standardOf = (characterKey: CharacterKey) =>
    'kqm' in result ? result.kqm.builds[characterKey]?.standard : undefined
  const standards = kqm
    ? standardsFor(members.map((m) => standardOf(m.characterKey)))
    : []
  /**
   * A cell's value (0: a standard the member's artifacts are at already, or above, or one no
   * artifacts were found for)
   */
  const cellOf = (characterKey: CharacterKey, id: RowId) => {
    const value = cells[characterKey]?.[id]
    if (!id.startsWith('standard:')) return value
    const reached =
      standardRank(standardOf(characterKey)) >=
      standardRank(id.slice(9) as KqmStandardKey)
    return reached || value === null ? 0 : value
  }
  const tips = useTips({
    parts: '[data-change]',
    touch: true,
    contentOf: ({ dataset }) => {
      const [characterKey, id] = dataset['change']!.split('|') as [
        CharacterKey,
        RowId,
      ]
      return (
        <ChangeTip
          value={cellOf(characterKey, id)}
          last={lastOf(cells, characterKey, id)}
          level={levelOf(cells, characterKey, id)}
          total={total}
          rotationTime={rotationTime}
        />
      )
    },
  })

  const groups: {
    label: ReactNode
    /** `all`: what the change is worth on everyone it raises, together */
    rows: { id: RowId; label: ReactNode; all?: number | null }[]
  }[] = [
    {
      // (an average 5★ roll, as the Improve tab's, or KQM's: said in the label, not only in the ⓘ)
      label: kqm
        ? t('teamOpt.sens.substatsKqm', '+1 KQM substat roll')
        : t('teamOpt.sens.substatsAverage', '+1 average substat roll'),
      rows: sensitivitySubstats.map((key) => ({
        id: `sub:${key}` as const,
        label: `${t(`statKey_gen:${key}`)}${percentKeys.includes(key) ? '%' : ''}`,
      })),
    },
    {
      label: t('teamOpt.sens.talents', '+1 talent level'),
      rows: sensitivityTalents.map((talent) => ({
        id: `talent:${talent}` as const,
        label: t(`teamOpt.sens.talent.${talent}`, talentNames[talent]),
      })),
    },
    {
      label: t('teamOpt.sens.levels', 'Level'),
      rows: levelsFor(kqm, levels).map((level) => ({
        id: `level:${level}` as const,
        label: t('teamOpt.sens.level', {
          defaultValue: 'Level {{level}}',
          level,
        }),
      })),
    },
    ...(standards.length
      ? [
          {
            label: t('teamOpt.sens.artifactTier', 'Artifact tier'),
            rows: standards.map(({ standard }) => ({
              id: `standard:${standard}` as const,
              label: kqmStandardShort(t, standard),
              all: cells.team?.[`standard:${standard}`],
            })),
          },
        ]
      : []),
  ]

  // (the artifact tiers take the longest: what the other rows say does not wait for them)
  const settled =
    done ||
    groups.every(({ rows }) =>
      rows.every(
        ({ id }) =>
          id.startsWith('standard:') ||
          members.every(
            ({ characterKey }) => cells[characterKey]?.[id] !== undefined
          )
      )
    )

  // The heatmap's scale, each member's best cells within a group (the 2 substats worth farming,
  // the talent worth raising: a level is always best at 100, the shading shows by how much) and
  // the best substat roll of the table, for the caption.
  // (an artifact tier is worth many times a roll: a scale of their own)
  const { max, maxStandard, top, best } = useMemo(() => {
    let max = 0
    const maxStandard = Math.max(
      0,
      ...members.flatMap(({ characterKey }) =>
        Object.entries(cells[characterKey] ?? {}).map(([id, value]) =>
          id.startsWith('standard:') ? (value ?? 0) : 0
        )
      )
    )
    let best:
      | { characterKey: CharacterKey; id: RowId; value: number }
      | undefined
    const top = new Set<string>()
    for (const { characterKey } of members) {
      const own = Object.entries(cells[characterKey] ?? {}).filter(
        (entry): entry is [RowId, number] =>
          typeof entry[1] === 'number' &&
          (entry[0].startsWith('sub:') ||
            entry[0].startsWith('talent:') ||
            entry[0].startsWith('level:'))
      )
      for (const [id, value] of own) {
        if (value > max) max = value
        if (id.startsWith('sub:') && (!best || value > best.value))
          best = { characterKey, id, value }
      }
      for (const [group, count] of [
        ['sub:', 2],
        ['talent:', 1],
      ] as const) {
        const ranked = own
          .filter(([id, value]) => id.startsWith(group) && value > 0.00005)
          .sort((a, b) => b[1] - a[1])
        const groupBest = ranked[0]?.[1] ?? 0
        ranked
          .slice(0, count)
          // only what matters: at least 0.10%, and at least a quarter of the member's best here
          .filter(([, value]) => value >= 0.001 && value >= groupBest * 0.25)
          .forEach(([id]) => top.add(`${characterKey}|${id}`))
      }
    }
    return { max, maxStandard, top, best }
  }, [cells, members])

  // Rows worth nothing to every member (no gain, or a talent already at its highest whose last
  // level adds nothing either) fold into one line under the table, once everything is computed, so
  // the rows that matter stand together.
  const [showAll, setShowAll] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `groups` is rebuilt per render from fixed row lists
  const noGain = useMemo(() => {
    const ids = new Set<RowId>()
    if (!settled) return ids
    for (const group of groups)
      for (const { id } of group.rows)
        if (
          members.every(({ characterKey }) => {
            const value = cellOf(characterKey, id)
            return (
              (value === null &&
                !(Math.abs(lastOf(cells, characterKey, id) ?? 0) >= 0.00005)) ||
              (value !== undefined &&
                value !== null &&
                Math.abs(value) < 0.00005)
            )
          })
        )
          ids.add(id)
    return ids
  }, [settled, cells, members])
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => showAll || !noGain.has(row.id)),
    }))
    .filter((group) => group.rows.length)
  const noGainLabels = groups
    .flatMap((group) => group.rows)
    .filter((row) => noGain.has(row.id))
    .map((row) => row.label)

  // the first column stays put when the table scrolls sideways (phones): opaque, as the inset
  const stickySx = {
    position: 'sticky' as const,
    left: 0,
    zIndex: 1,
    bgcolor: TILE,
  }
  const info = (
    <>
      {kqm
        ? t(
            'teamOpt.sens.infoKqmStandards',
            'Each cell: the team’s rotation damage with that one change on that member’s KQM build, against the builds above (same rotation, buffs and weapons). A roll is one of the member’s artifact standard’s rolls (an average one, a highest one for Perfect; 0.8 of it on a 4★ piece); talents and levels go up from KQM’s. An artifact tier keeps the weapon and sets, with main stats and rolls found again at that tier (rolls go to missing Energy Recharge first); “all” is everyone on a lower tier raised to it at once.'
          )
        : t(
            'teamOpt.sens.info',
            'Each cell: the team’s rotation damage with that one change on that member, against the result above (same rotation, buffs, artifacts and weapons). A roll is an average 5★ roll, as in the Improve tab’s Substat value.'
          )}
      {settled && best && best.value > 0.00005 && (
        <Box component="span" sx={{ display: 'block', mt: 1 }}>
          <HowToRead best={best} gender={gender} />
        </Box>
      )}
    </>
  )

  return (
    // half the page's width on large screens (as the user prefers), the whole width below that
    <Box
      component="section"
      sx={{
        ...bentoTileSx,
        p: { xs: 1.5, sm: 2 },
        minWidth: 0,
        width: { xs: '100%', lg: 'calc(50% - 8px)' },
        alignSelf: 'flex-start',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          minHeight: 32,
          mb: 1,
        }}
      >
        <Typography
          component="h2"
          sx={{
            ...type.title,
            fontSize: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
          }}
        >
          {t('teamOpt.sens.title', 'What raises team damage')}
          <InfoTooltipInline title={info} />
        </Typography>
      </Box>
      {/* the table's best change, in a line: what to work on first */}
      <BestLine best={settled ? best : undefined} />
      {tips.element}
      <Box
        {...tips.on}
        sx={{ overflowX: 'auto', overflowY: 'hidden', mx: -0.5 }}
      >
        <Box
          component="table"
          sx={(theme) => ({
            width: '100%',
            // past this, the table scrolls inside its inset (phones)
            minWidth: { xs: 148 + members.length * 96, sm: 0 },
            tableLayout: 'fixed',
            borderCollapse: 'separate',
            borderSpacing: 0,
            ...numSx,
            '& th, & td': {
              borderTop: hairline,
              px: { xs: 1, sm: 1.5 },
              py: 0.75,
              fontSize: 13.5,
              lineHeight: 1.45,
            },
            // a row's hover, across its sticky label too
            '& tbody tr.row': quickSx,
            '& tbody tr.row:hover > *': {
              backgroundImage: `linear-gradient(${alpha(theme.palette.text.primary, 0.04)}, ${alpha(theme.palette.text.primary, 0.04)})`,
            },
            // the hovered cell's column too (a crosshair): its tiles ringed, its member's name lit
            [finePointer]: Object.fromEntries<SystemStyleObject<Theme>>(
              members.flatMap((_, i): [string, SystemStyleObject<Theme>][] => [
                [
                  `&:has(tbody tr.row > td:nth-child(${i + 2}):hover) tbody tr.row > td:nth-child(${i + 2}) > div`,
                  {
                    boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.14)}`,
                  },
                ],
                [
                  `&:has(tbody tr.row > td:nth-child(${i + 2}):hover) thead th:nth-child(${i + 2})`,
                  { color: theme.palette.text.primary },
                ],
              ])
            ),
            '& tbody tr.row > td > div:hover': {
              boxShadow: `inset 0 0 0 1.5px ${alpha(theme.palette.text.primary, 0.32)}`,
              filter: 'brightness(1.15)',
            },
          })}
        >
          <colgroup>
            <Box component="col" sx={{ width: { xs: 148, sm: 164 } }} />
            {members.map(({ characterKey }) => (
              <col key={characterKey} />
            ))}
          </colgroup>
          <thead>
            <Box component="tr" sx={{ '& th': { borderTop: 'none', py: 1 } }}>
              <Box component="th" sx={stickySx} />
              {members.map(({ characterKey }) => (
                <Box
                  component="th"
                  key={characterKey}
                  scope="col"
                  sx={{ textAlign: 'center' }}
                >
                  {/* (phones: the name under its portrait, to fit a narrow column) */}
                  <Box
                    sx={{
                      display: 'flex',
                      flexDirection: { xs: 'column', sm: 'row' },
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: { xs: 0.25, sm: 0.75 },
                      minWidth: 0,
                    }}
                  >
                    <MemberAvatar characterKey={characterKey} size={26} />
                    <Typography
                      component="span"
                      sx={{
                        fontSize: { xs: 12.5, sm: 13.5 },
                        fontWeight: 600,
                        minWidth: 0,
                        maxWidth: '100%',
                      }}
                      noWrap
                    >
                      <CharacterName
                        characterKey={characterKey}
                        gender={gender}
                      />
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          </thead>
          <tbody>
            {visibleGroups.map((group, g) => (
              <Fragment
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
                key={g}
              >
                {/* the group's label in the sticky first column: a cell spanning the table would scroll away */}
                <Box
                  component="tr"
                  sx={{
                    // a stronger line between groups than between rows
                    '& > th, & > td': {
                      borderTopColor: tokens.hairlineStrong,
                      pt: 1.25,
                      pb: 0.5,
                    },
                  }}
                >
                  <Box
                    component="th"
                    scope="rowgroup"
                    sx={{
                      ...stickySx,
                      ...smallLabelSx,
                      textAlign: 'left',
                    }}
                  >
                    {group.label}
                  </Box>
                  {members.map(({ characterKey }) => (
                    <td key={characterKey} />
                  ))}
                </Box>
                {group.rows.map((row) => (
                  <tr key={row.id} className="row">
                    <Box
                      component="th"
                      scope="row"
                      sx={{
                        ...stickySx,
                        '&&': { borderTop: 'none' },
                        textAlign: 'left',
                        fontWeight: 400,
                        color: 'text.secondary',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {row.label}
                      {typeof row.all === 'number' && ' '}
                      {typeof row.all === 'number' && (
                        <Box
                          component="span"
                          sx={{ ml: 0.25, fontSize: 11.5, ...numSx }}
                        >
                          {t('teamOpt.sens.standardAll', {
                            defaultValue: 'all {{gain}}',
                            gain: `${row.all > 0 ? '+' : ''}${(row.all * 100).toFixed(1)}%`,
                          })}
                        </Box>
                      )}
                    </Box>
                    {members.map(({ characterKey }, i) => (
                      <SensitivityCell
                        key={characterKey}
                        change={`${characterKey}|${row.id}`}
                        value={cellOf(characterKey, row.id)}
                        last={lastOf(cells, characterKey, row.id)}
                        level={levelOf(cells, characterKey, row.id)}
                        current={
                          kqm
                            ? row.id ===
                              `standard:${standardOf(characterKey) ?? 'kqms'}`
                            : row.id === `level:${levels[i]}`
                        }
                        max={row.id.startsWith('standard:') ? maxStandard : max}
                        highlight={top.has(`${characterKey}|${row.id}`)}
                      />
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </Box>
      </Box>
      {/* the rows worth nothing here, in one muted line, and the switch to list them */}
      {!!noGainLabels.length && (
        <Typography
          component="p"
          sx={{ ...type.label, fontWeight: 400, mt: 1.25, lineHeight: 1.6 }}
        >
          {t('teamOpt.sens.noGain', 'No gain for this team:')}{' '}
          {noGainLabels.map((label, i) => (
            <Fragment
              // biome-ignore lint/suspicious/noArrayIndexKey: labels follow the fixed row order
              key={i}
            >
              {i ? ', ' : ''}
              {label}
            </Fragment>
          ))}
          {' · '}
          <ButtonBase
            onClick={() => setShowAll((show) => !show)}
            aria-pressed={showAll}
            sx={{
              verticalAlign: 'baseline',
              fontSize: 'inherit',
              fontWeight: 600,
              lineHeight: 'inherit',
              color: 'text.primary',
              borderRadius: 0.5,
              textDecoration: 'underline',
              textDecorationColor: alpha(giTokens.parchment, 0.3),
              textUnderlineOffset: 3,
              ...quickSx,
              ...focusSx,
              '&:hover': { textDecorationColor: 'currentColor' },
            }}
          >
            {showAll
              ? t('teamOpt.sens.hideNoGain', 'Hide these rows')
              : t('teamOpt.sens.showNoGain', 'Show these rows')}
          </ButtonBase>
        </Typography>
      )}
    </Box>
  )
})

/**
 * A talent row's cell at its highest: what its last level adds (undefined: not a talent row, the
 * talent can still go up, or not known or valued)
 */
function lastOf(
  cells: Cells,
  characterKey: CharacterKey,
  id: RowId
): number | undefined {
  if (!id.startsWith('talent:')) return undefined
  const last = cells[characterKey]?.[`talentLast:${id.slice(7)}` as RowId]
  return typeof last === 'number' ? last : undefined
}

/** A talent row's level at its highest (undefined: not a talent row, or not known) */
function levelOf(
  cells: Cells,
  characterKey: CharacterKey,
  id: RowId
): number | undefined {
  if (!id.startsWith('talent:')) return undefined
  const level = cells[characterKey]?.[`talentLevel:${id.slice(7)}` as RowId]
  return typeof level === 'number' && level > 1 ? level : undefined
}

const talentNames: Record<SensitivityTalent, string> = {
  auto: 'Normal Attack',
  skill: 'Elemental Skill',
  burst: 'Elemental Burst',
}

/** A gain's and a loss's hues (the heatmap's) */
const GAIN = '#34d399'
const LOSS = '#fb7185'

/** The figures behind a cell's percent: what the team does without the change and with it */
export function ChangeTip({
  value,
  last,
  level,
  total,
  rotationTime,
}: {
  value: number | null | undefined
  last?: number
  level?: number
  /** The team's damage per rotation as it is */
  total: number
  rotationTime: number | undefined
}) {
  const { t } = useTranslation('page_team')
  // (the difference of the two figures as they are shown, so that they add up)
  const [from, to] = (
    typeof value === 'number'
      ? [total, total * (1 + value)]
      : [total / (1 + (last ?? 0)), total]
  ).map((damage) => Math.round(damage / (rotationTime || 1)))
  const gain = to - from
  return (
    <Box sx={numSx}>
      {value === null && level && (
        <Box sx={{ mb: 0.5 }}>
          {t('teamOpt.sens.lastTip', {
            defaultValue:
              'At its highest: what level {{to}} adds over level {{from}}',
            from: level - 1,
            to: level,
          })}
        </Box>
      )}
      <Box sx={smallLabelSx}>
        {rotationTime
          ? t('teamOpt.result.dps', 'Team DPS')
          : t('teamOpt.result.total', 'Rotation damage')}
      </Box>
      <Box sx={{ fontSize: 14, whiteSpace: 'nowrap' }}>
        {formatRateFull(from, undefined)}
        {' → '}
        <b>{formatRateFull(to, undefined)}</b>
        {!!gain && (
          <Box component="span" sx={{ ml: 1, color: gain < 0 ? LOSS : GAIN }}>
            {gain < 0 ? '−' : '+'}
            {formatRateFull(Math.abs(gain), undefined)}
          </Box>
        )}
      </Box>
    </Box>
  )
}

/** (kept as it is while other cells come in) */
export const SensitivityCell = memo(function SensitivityCell({
  change,
  value,
  last,
  level,
  current = false,
  max,
  highlight,
}: {
  /** Whose change it is, and which: what its tooltip is found by */
  change: string
  /** undefined: still computing; null: not possible (a talent at its highest) */
  value: number | null | undefined
  /** A talent at its highest: what its last level adds, and that level */
  last?: number
  level?: number
  /** A level row at the member's own level */
  current?: boolean
  max: number
  highlight: boolean
}) {
  const { t } = useTranslation('page_team')
  if (value === undefined)
    return (
      <Box component="td" sx={cellSx}>
        <Skeleton
          variant="rounded"
          animation="wave"
          height={30}
          sx={{ borderRadius: '8px' }}
        />
      </Box>
    )
  const zero = value === null || Math.abs(value) < 0.00005
  const share = !zero && value > 0 && max > 0 ? value / max : 0
  // (no step to take: a quiet tile, the figure there to compare talents by)
  const lastShown =
    value === null && typeof last === 'number' && Math.abs(last) >= 0.00005
  return (
    <Box component="td" sx={cellSx}>
      {/* a heatmap tile: a gain deeper and brighter as it grows (the table's largest, the
          deepest), a loss in rose, nothing a faint dash on an empty tile */}
      <Box
        data-change={lastShown || !zero ? change : undefined}
        sx={{
          display: 'grid',
          placeItems: 'center',
          minHeight: 30,
          borderRadius: '8px',
          whiteSpace: 'nowrap',
          fontSize: 13,
          transition:
            'background-color .2s, color .2s, box-shadow .15s, filter .15s',
          ...bloomInSx(),
          // (the best next step: an emerald rim)
          ...(highlight && {
            boxShadow: `inset 0 0 0 1px ${alpha(GAIN, 0.55)}`,
          }),
          ...(lastShown
            ? {
                bgcolor: alpha(giTokens.parchment, 0.045),
                color: alpha(giTokens.parchment, 0.7),
              }
            : zero
              ? {
                  bgcolor: alpha(giTokens.parchment, 0.025),
                  color: 'text.disabled',
                }
              : value < 0
                ? {
                    bgcolor: alpha(LOSS, 0.14),
                    color: '#fecdd3',
                    fontWeight: 600,
                  }
                : {
                    bgcolor: alpha(GAIN, 0.07 + 0.4 * share),
                    color:
                      share > 0.55 || highlight
                        ? '#ecfdf5'
                        : alpha(giTokens.parchment, 0.82),
                    fontWeight: highlight ? 700 : share > 0.55 ? 600 : 500,
                  }),
        }}
      >
        {/* a talent already at its highest: its last step and what it adds ("max" alone when it
            adds nothing); a faint dash: no gain (quieter than "0.00%") */}
        {lastShown ? (
          <Box
            component="span"
            sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.75 }}
          >
            <Box
              component="span"
              sx={{ fontSize: 11, color: 'text.disabled', ...numSx }}
            >
              {level ? `${level - 1}→${level}` : t('teamOpt.sens.max', 'max')}
            </Box>
            {formatChange(last!)}
          </Box>
        ) : value === null ? (
          t('teamOpt.sens.max', 'max')
        ) : zero ? (
          current ? (
            t('teamOpt.sens.now', 'now')
          ) : (
            '–'
          )
        ) : (
          formatChange(value)
        )}
      </Box>
    </Box>
  )
})
/** A value's cell: no line of its own, its tile spaced from the next */
const cellSx = { '&&': { p: '3px', borderTop: 'none' } } as const

/** The table's best substat roll, above it: who, which stat and how much (its place kept until known) */
function BestLine({
  best,
}: {
  best: { characterKey: CharacterKey; id: RowId; value: number } | undefined
}) {
  const { t } = useTranslation(['page_team', 'statKey_gen'])
  const { gender } = useDBMeta()
  const shown = best && best.value > 0.00005 ? best : undefined
  const which = shown?.id.split(':')[1] ?? ''
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        minHeight: 56,
        mb: 1.25,
        px: 1.5,
        py: 1,
        borderRadius: '12px',
        bgcolor: alpha(giTokens.parchment, 0.03),
        border: `1px solid ${alpha(giTokens.parchment, 0.05)}`,
        ...(shown && {
          backgroundImage: `radial-gradient(240px 90px at 0% 50%, ${alpha(GAIN, 0.14)}, transparent 75%)`,
        }),
      }}
    >
      {shown ? (
        <>
          <MemberAvatar characterKey={shown.characterKey} size={32} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              component="span"
              sx={{ ...smallLabelSx, display: 'block' }}
            >
              {t('teamOpt.sens.bestLabel', 'Best next step')}
            </Typography>
            <Typography
              sx={{
                fontSize: 14,
                fontWeight: 600,
                mt: 0.25,
                lineHeight: 1.35,
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: 2,
                overflow: 'hidden',
              }}
            >
              {t('teamOpt.sens.bestRoll', {
                defaultValue: '+1 {{stat}} roll on',
                stat: `${t(`statKey_gen:${which}`)}${percentKeys.includes(which as SubstatKey) ? '%' : ''}`,
              })}{' '}
              <CharacterName
                characterKey={shown.characterKey}
                gender={gender}
              />
            </Typography>
          </Box>
          <Typography
            sx={{
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: GAIN,
              ...numSx,
            }}
          >
            +{formatChange(shown.value)}
          </Typography>
        </>
      ) : (
        <Skeleton variant="text" width="60%" sx={{ fontSize: 14 }} />
      )}
    </Box>
  )
}

/** The table's best cell, in words */
function HowToRead({
  best,
  gender,
}: {
  best: { characterKey: CharacterKey; id: RowId; value: number }
  gender: 'F' | 'M'
}) {
  const { t } = useTranslation(['page_team', 'statKey_gen'])
  const [kind, which] = best.id.split(':')
  const name = (
    <CharacterName characterKey={best.characterKey} gender={gender} />
  )
  const value = formatChange(best.value)
  if (kind === 'sub') {
    const stat = `${t(`statKey_gen:${which}`)}${percentKeys.includes(which) ? '%' : ''}`
    return (
      <Trans
        t={t}
        i18nKey="teamOpt.sens.readSubstat"
        defaults="How to read it: one extra {{stat}} roll on <name/>’s artifacts raises the team’s damage by {{value}}."
        values={{ stat, value }}
        components={{ name }}
      />
    )
  }
  if (kind === 'talent') {
    const talent = t(
      `teamOpt.sens.talent.${which}`,
      talentNames[which as SensitivityTalent]
    )
    return (
      <Trans
        t={t}
        i18nKey="teamOpt.sens.readTalent"
        defaults="How to read it: one more {{talent}} level on <name/> raises the team’s damage by {{value}}."
        values={{ talent, value }}
        components={{ name }}
      />
    )
  }
  return (
    <Trans
      t={t}
      i18nKey="teamOpt.sens.readLevel"
      defaults="How to read it: <name/> at level {{level}} raises the team’s damage by {{value}}."
      values={{ level: which, value }}
      components={{ name }}
    />
  )
}
