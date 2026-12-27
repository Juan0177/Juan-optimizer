import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded'
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded'
import { Box, Checkbox, IconButton, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { formatRateFull } from './format'
import { hairline, insetSx, numSx, Segmented, type } from './ui'
import { VersionFaces } from './VersionFaces'
import type { VersionRow } from './versionRows'
import { versionTitle } from './versionRows'

export type PictureOrder = 'dps' | 'custom'

/** Beside the picture (from tablets up) */
const COLUMN = '@container (max-width: 300px)'
/** …or under it, on a phone */
const NARROW = '@container (max-width: 460px)'

/** A team that can be on the picture: ticked when it is, moved by hand in one's own order */
function PictureTeam({
  row,
  name,
  title = name,
  rootMembers,
  isOn,
  isLast,
  onToggle,
  onUp,
  onDown,
}: {
  row: VersionRow
  name: string
  /** What stands for its name where there is little room */
  title?: string
  rootMembers?: VersionRow['members']
  isOn: boolean
  /** The last one on it: it stays */
  isLast: boolean
  onToggle: () => void
  /** Moves it (absent: it is at that end); `null`: by DPS, it can't be moved */
  onUp?: (() => void) | null
  onDown?: (() => void) | null
}) {
  const { t, i18n } = useTranslation('page_team')
  const { teams } = useDatabase()
  const arrow = (
    move: (() => void) | undefined,
    label: string,
    icon: JSX.Element
  ) => (
    <IconButton
      size="small"
      disabled={!move}
      onClick={move}
      aria-label={label}
      sx={{ p: 1, [COLUMN]: { p: 0.25 } }}
    >
      {icon}
    </IconButton>
  )
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        pl: 0.25,
        pr: 1,
        minHeight: 48,
        '& + &': { borderTop: hairline },
      }}
    >
      <Box
        component="label"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          flex: 1,
          minWidth: 0,
          py: 0.75,
          cursor: 'pointer',
        }}
      >
        <Checkbox
          size="small"
          checked={isOn}
          disabled={isOn && isLast}
          onChange={onToggle}
          inputProps={{
            'aria-label': t('teamOpt.versions.onPicture', {
              defaultValue: '{{team}} on the picture',
              team: name,
            }),
          }}
          sx={{ p: 0.75 }}
        />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            columnGap: 1.25,
            flex: 1,
            minWidth: 0,
            opacity: isOn ? 1 : 0.45,
            // (the faces and the DPS over the name)
            [NARROW]: { flexWrap: 'wrap', rowGap: 0.5 },
          }}
        >
          <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
            <VersionFaces
              row={row}
              rootMembers={rootMembers}
              rootKqm={teams.get(row.id)?.teamOpt?.kqm}
              size={28}
              onlyOwn
            />
          </Box>
          <Typography
            title={name}
            sx={{
              ...type.body,
              flex: 1,
              minWidth: 0,
              lineHeight: 1.3,
              overflowWrap: 'anywhere',
              [NARROW]: { order: 1, flex: '1 0 100%', fontSize: 12.5 },
            }}
          >
            {title}
          </Typography>
          <Typography
            sx={{ ...type.body, ...numSx, fontWeight: 650, ml: 'auto' }}
          >
            {row.value !== undefined
              ? formatRateFull(row.value, undefined, i18n?.language)
              : '–'}
          </Typography>
        </Box>
      </Box>
      {onUp !== null && onDown !== null && (
        <Box
          sx={{
            display: 'flex',
            ml: 0.5,
            [COLUMN]: { flexDirection: 'column' },
          }}
        >
          {arrow(
            onUp,
            t('teamOpt.versions.moveUp', 'Move up'),
            <ArrowUpwardRoundedIcon fontSize="small" />
          )}
          {arrow(
            onDown,
            t('teamOpt.versions.moveDown', 'Move down'),
            <ArrowDownwardRoundedIcon fontSize="small" />
          )}
        </Box>
      )}
    </Box>
  )
}

/** Which teams are on the picture, and their order: best first, or arranged by hand */
export function PictureTeams({
  rows,
  leftOut,
  rootId,
  order,
  arranged,
  left,
  onOrder,
  onArrange,
  onLeave,
}: {
  /** best first */
  rows: readonly VersionRow[]
  /** How many can't be on it: not run with these settings */
  leftOut: number
  rootId: string
  order: PictureOrder
  arranged: readonly string[]
  /** left off the picture */
  left: readonly string[]
  onOrder: (order: PictureOrder) => void
  onArrange: (ids: string[]) => void
  onLeave: (ids: string[]) => void
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const database = useDatabase()
  const byId = new Map(rows.map((r) => [r.id, r]))
  const rootMembers = teamOptMembers(database, rootId).map(
    (m) => m.characterKey
  )
  const isCustom = order === 'custom'
  const best = rows.map((r) => r.id)
  const ids = isCustom ? arranged : best
  const count = ids.length - left.length
  const move = (at: number, by: number) => {
    const next = [...arranged]
    const [id] = next.splice(at, 1)
    next.splice(at + by, 0, id)
    onArrange(next)
  }
  const quick = [
    ...[4, 8, 12]
      .filter((n) => n < best.length)
      .map((n) => ({
        value: `${n}`,
        label: t('teamOpt.versions.best', {
          defaultValue: 'Best {{count}}',
          count: n,
        }),
        left: best.slice(n),
      })),
    {
      value: 'all',
      label: t('teamOpt.versions.allTeams', 'All'),
      left: [] as string[],
    },
  ]
  const picked = quick.find(
    (q) =>
      q.left.length === left.length && q.left.every((x) => left.includes(x))
  )
  return (
    <Box
      sx={{
        containerType: 'inline-size',
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        minHeight: 0,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Typography sx={{ fontSize: 13, fontWeight: 650, ...numSx }}>
          {t('teamOpt.versions.teamsOnPicture', {
            defaultValue: 'Teams: {{count}} of {{total}}',
            count,
            total: ids.length,
          })}
        </Typography>
        <Segmented
          size="small"
          value={order}
          onChange={onOrder}
          aria-label={t('teamOpt.versions.order', 'Order')}
          options={[
            { value: 'dps', label: t('teamOpt.versions.orderDps', 'By DPS') },
            {
              value: 'custom',
              label: t('teamOpt.versions.orderCustom', 'Your order'),
            },
          ]}
        />
      </Box>
      {rows.length > 4 && (
        <Segmented
          size="small"
          fullWidth
          value={picked?.value}
          onChange={(value) =>
            onLeave(quick.find((q) => q.value === value)!.left)
          }
          aria-label={t('teamOpt.versions.teamsPicked', 'Teams on the picture')}
          options={quick}
        />
      )}
      <Box
        sx={{
          ...insetSx,
          minHeight: 0,
          overflowX: 'hidden',
          overflowY: 'auto',
        }}
      >
        {ids.map((id, i) => {
          const row = byId.get(id)
          if (!row) return null
          const isOn = !left.includes(id)
          const isOriginal = id === rootId
          const { isAutoNamed, changes, number } = versionTitle(
            row,
            rootMembers,
            { i18n, gender }
          )
          return (
            <PictureTeam
              key={id}
              row={row}
              name={
                isOriginal ? (database.teams.get(rootId)?.name ?? '') : row.name
              }
              title={
                !isOriginal && isAutoNamed && changes.length
                  ? `${changes.join(' · ')}${number}`
                  : undefined
              }
              rootMembers={isOriginal ? undefined : rootMembers}
              isOn={isOn}
              isLast={count === 1}
              onToggle={() =>
                onLeave(isOn ? [...left, id] : left.filter((x) => x !== id))
              }
              onUp={isCustom ? (i > 0 ? () => move(i, -1) : undefined) : null}
              onDown={
                isCustom
                  ? i < ids.length - 1
                    ? () => move(i, 1)
                    : undefined
                  : null
              }
            />
          )
        })}
        {leftOut > 0 && (
          <Typography
            sx={{
              ...type.label,
              ...numSx,
              px: 1.25,
              py: 1,
              borderTop: hairline,
            }}
          >
            {t('teamOpt.versions.notOnPicture', {
              defaultValue_one: '{{count}} not run yet is left out',
              defaultValue_other: '{{count}} not run yet are left out',
              count: leftOut,
            })}
          </Typography>
        )}
      </Box>
    </Box>
  )
}
