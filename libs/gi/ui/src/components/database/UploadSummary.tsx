import type {
  ArtCharDatabase,
  ImportResult,
  ImportResultCounter,
  MergeResultCounter,
} from '@genshin-optimizer/gi/db'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'

const MAX_INVALID_PREVIEW = 25

type Counter = MergeResultCounter<unknown> | ImportResultCounter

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
  const before = (result: Counter) =>
    'beforeImport' in result ? result.beforeImport : result.beforeMerge
  const rows = (
    [
      ['chars', characters, database.chars.values.length],
      ['weapons', weapons, database.weapons.values.length],
      ['arts', artifacts, database.arts.values.length],
      ['teams', teams, database.teams.values.length],
      ['loadouts', teamChars, database.teamChars.values.length],
      ['builds', builds, database.builds.entries.length],
      ['buildTcs', buildTcs, database.buildTcs.entries.length],
    ] as [string, Counter, number][]
  ).filter(([, result, after]) => result.import || before(result) || after)
  const columns: {
    key: string
    label: string
    value: (result: Counter) => number | undefined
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
    },
    {
      key: 'upgraded',
      label: name('upgraded'),
      value: (result) =>
        'upgraded' in result ? result.upgraded.length : undefined,
    },
    {
      key: 'unchanged',
      label: name('unchanged'),
      value: (result) =>
        'unchanged' in result ? result.unchanged.length : undefined,
      wide: true,
    },
    {
      key: 'removed',
      label: name('removed'),
      value: (result) =>
        'remove' in result ? result.remove.length : undefined,
      color: 'warning.main',
    },
    {
      key: 'notInImport',
      label: name('notInImport'),
      value: (result) =>
        'notInImport' in result ? result.notInImport : undefined,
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
            px: 0.75,
            textAlign: 'right',
            fontWeight: 500,
            borderBottom: `1px solid ${giTokens.hairline}`,
          },
          '& th:first-of-type': { pl: 0, textAlign: 'left' },
          '& td:last-of-type, & thead th:last-of-type': {
            pr: 0,
            whiteSpace: 'nowrap',
          },
          '& thead th': { color: 'text.secondary' },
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
              {shown.map(({ key, value, color, wide }) => {
                const n = value(result)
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
                    {n === undefined ? '' : n.toLocaleString()}
                  </Box>
                )
              })}
              <td>
                {before(result) !== after && (
                  <Box component="span" sx={{ color: 'text.secondary' }}>
                    {before(result).toLocaleString()} →{' '}
                  </Box>
                )}
                <strong>{after.toLocaleString()}</strong>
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
    </>
  )
}
