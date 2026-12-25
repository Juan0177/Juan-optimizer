import type {
  ArtCharDatabase,
  ImportResult,
  ImportResultCounter,
  MergeResultCounter,
} from '@genshin-optimizer/gi/db'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, ButtonBase, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UploadItems } from './UploadItems'
import { UploadItemsDialog } from './UploadItems'

const MAX_INVALID_PREVIEW = 25

type Counter = MergeResultCounter<unknown> | ImportResultCounter

const listed = ['chars', 'weapons', 'arts']
/** The items a number counts, for the kinds they can be shown of */
const itemsOf = (kind: string, items: readonly unknown[] | undefined) =>
  items?.length && listed.includes(kind)
    ? ({ kind, items } as UploadItems)
    : undefined

const invalidPreview = (invalid: unknown[]) =>
  JSON.stringify(invalid.slice(0, MAX_INVALID_PREVIEW), undefined, 2) +
  (invalid.length > MAX_INVALID_PREVIEW
    ? `\n... (+${invalid.length - MAX_INVALID_PREVIEW} more)`
    : '')

/** What the file has and what the database will hold with it, a line per kind */
export function GOODUploadInfo({
  importResult: {
    source,
    artifacts,
    characters,
    weapons,
    builds,
    buildTcs,
    teamChars,
    teams,
  },
  importedDatabase: database,
}: {
  importResult: ImportResult
  importedDatabase: ArtCharDatabase
}) {
  const { t } = useTranslation('settings')
  // (the names' own colons: "Characters:")
  const name = (key: string) => t(`count.${key}`).replace(/\s*[:：]\s*$/, '')
  const [open, setOpen] = useState<{ title: string; list: UploadItems }>()
  const before = (result: Counter) =>
    'beforeImport' in result ? result.beforeImport : result.beforeMerge
  const rows = (
    [
      ['chars', characters, database.chars.values],
      ['weapons', weapons, database.weapons.values],
      ['arts', artifacts, database.arts.values],
      ['teams', teams, database.teams.values],
      ['loadouts', teamChars, database.teamChars.values],
      ['builds', builds, database.builds.entries],
      ['buildTcs', buildTcs, database.buildTcs.entries],
    ] as [string, Counter, readonly unknown[]][]
  ).filter(
    ([, result, after]) => result.import || before(result) || after.length
  )
  const columns: {
    key: string
    label: string
    value: (result: Counter) => number | undefined
    /** What it counts (absent: not told) */
    items?: (result: Counter) => readonly unknown[] | undefined
    color?: string
    wide?: boolean
  }[] = [
    {
      key: 'import',
      label: t('count.inFile', 'In the file'),
      value: (result) => result.import,
    },
    {
      key: 'new',
      label: name('new'),
      value: (result) => ('new' in result ? result.new.length : undefined),
      items: (result) => ('new' in result ? result.new : undefined),
    },
    {
      key: 'upgraded',
      label: name('upgraded'),
      value: (result) =>
        'upgraded' in result ? result.upgraded.length : undefined,
      items: (result) => ('upgraded' in result ? result.upgraded : undefined),
    },
    {
      key: 'unchanged',
      label: name('unchanged'),
      value: (result) =>
        'unchanged' in result ? result.unchanged.length : undefined,
      items: (result) => ('unchanged' in result ? result.unchanged : undefined),
      wide: true,
    },
    {
      key: 'removed',
      label: name('removed'),
      value: (result) =>
        'remove' in result ? result.remove.length : undefined,
      items: (result) => ('remove' in result ? result.remove : undefined),
      color: 'warning.main',
    },
    {
      key: 'notInImport',
      label: name('notInImport'),
      value: (result) =>
        'notInImport' in result ? result.notInImport : undefined,
      items: (result) => ('kept' in result ? result.kept : undefined),
      wide: true,
    },
  ]
  // (a column nothing is in says nothing)
  const shown = columns.filter(({ value }) =>
    rows.some(([, result]) => value(result))
  )
  const invalid = rows.flatMap(([key, result]) =>
    'invalid' in result && result.invalid?.length
      ? [{ key, items: result.invalid as unknown[], total: result.import }]
      : []
  )
  return (
    <>
      <Typography sx={{ mb: 0.5, fontSize: 13, color: 'text.secondary' }}>
        {t('uploadCard.dbSource')}{' '}
        <Box component="strong" sx={{ color: 'text.primary' }}>
          {source}
        </Box>
      </Typography>
      <Box
        component="table"
        sx={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 13,
          fontVariantNumeric: 'tabular-nums',
          '& th, & td': {
            py: 0.75,
            px: { xs: 0.5, sm: 0.75 },
            textAlign: 'right',
            fontWeight: 500,
            borderBottom: `1px solid ${giTokens.hairline}`,
          },
          '& th:first-of-type': { pl: 0, textAlign: 'left' },
          '& td:last-of-type, & thead th:last-of-type': { pr: 0 },
          '& td:last-of-type': { whiteSpace: 'nowrap' },
          '& thead th': {
            color: 'text.secondary',
            fontSize: { xs: 12, sm: 'inherit' },
          },
          '& thead th:last-of-type': {
            whiteSpace: { xs: 'normal', sm: 'nowrap' },
          },
          '& tbody tr:last-of-type > *': { borderBottom: 0 },
        }}
      >
        <thead>
          <tr>
            <th aria-label={t('count.kind', 'Kind')} />
            {shown.map(({ key, label, wide }) => (
              <Box
                key={key}
                component="th"
                scope="col"
                sx={{
                  display: wide ? { xs: 'none', sm: 'table-cell' } : undefined,
                }}
              >
                {label}
              </Box>
            ))}
            <th scope="col">{name('dbTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([kind, result, after]) => (
            <tr key={kind}>
              <th scope="row">{name(kind)}</th>
              {shown.map(({ key, label, value, items, color, wide }) => {
                const n = value(result)
                const list = itemsOf(kind, items?.(result))
                const title = `${name(kind)} · ${label}`
                return (
                  <Box
                    key={key}
                    component="td"
                    sx={{
                      display: wide
                        ? { xs: 'none', sm: 'table-cell' }
                        : undefined,
                      color: n ? color : 'text.disabled',
                    }}
                  >
                    {n === undefined ? (
                      ''
                    ) : list ? (
                      <OpenItems
                        label={`${title}: ${n.toLocaleString()}`}
                        onClick={() => setOpen({ title, list })}
                      >
                        {n.toLocaleString()}
                      </OpenItems>
                    ) : (
                      n.toLocaleString()
                    )}
                  </Box>
                )
              })}
              <td>
                {before(result) !== after.length && (
                  <Box
                    component="span"
                    sx={{
                      // (over the total where the table has no room for both)
                      display: { xs: 'block', sm: 'inline' },
                      color: 'text.secondary',
                    }}
                  >
                    {before(result).toLocaleString()} →{' '}
                  </Box>
                )}
                <Total
                  title={`${name(kind)} · ${name('dbTotal')}`}
                  list={itemsOf(kind, after)}
                  count={after.length}
                  onOpen={setOpen}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </Box>
      {invalid.map(({ key, items, total }) => (
        <Box
          key={key}
          component="details"
          sx={{ mt: 1, fontSize: 13, '& summary': { cursor: 'pointer' } }}
        >
          <Box component="summary" sx={{ color: 'error.main' }}>
            {name(key)} · {t('count.invalid')}{' '}
            <strong>{items.length.toLocaleString()}</strong> /{' '}
            {total.toLocaleString()}
          </Box>
          <Box
            component="pre"
            sx={{
              m: 0,
              mt: 0.75,
              p: 1.25,
              maxHeight: 220,
              overflow: 'auto',
              fontSize: 12,
              borderRadius: 1,
              bgcolor: giTokens.panelDark,
            }}
          >
            {invalidPreview(items)}
          </Box>
        </Box>
      ))}
      {open && (
        <UploadItemsDialog
          title={open.title}
          list={open.list}
          database={database}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  )
}

function Total({
  title,
  list,
  count,
  onOpen,
}: {
  title: string
  list?: UploadItems
  count: number
  onOpen: (open: { title: string; list: UploadItems }) => void
}) {
  const text = <strong>{count.toLocaleString()}</strong>
  if (!list) return text
  return (
    <OpenItems
      label={`${title}: ${count.toLocaleString()}`}
      onClick={() => onOpen({ title, list })}
    >
      {text}
    </OpenItems>
  )
}

/** A number that opens the list of what it counts */
function OpenItems({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <ButtonBase
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onClick}
      sx={{
        // (a larger target than the number, in the same place)
        px: 0.75,
        py: 0.5,
        mx: -0.75,
        my: -0.5,
        borderRadius: '6px',
        font: 'inherit',
        color: 'inherit',
        textDecoration: 'underline dotted',
        textDecorationColor: alpha(giTokens.parchment, 0.45),
        textUnderlineOffset: '3px',
        transition: 'background-color .12s',
        '&:hover': { bgcolor: alpha(giTokens.parchment, 0.09) },
        '&:focus-visible': { outline: `2px solid ${giTokens.gold}` },
      }}
    >
      {children}
    </ButtonBase>
  )
}
