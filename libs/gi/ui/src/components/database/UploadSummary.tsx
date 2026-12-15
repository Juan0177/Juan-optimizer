import { CardThemed } from '@genshin-optimizer/common/ui'
import type {
  ArtCharDatabase,
  ImportResult,
  ImportResultCounter,
  MergeResultCounter,
} from '@genshin-optimizer/gi/db'
import { Box, CardContent, Divider, Grid, Typography } from '@mui/material'
import { Trans, useTranslation } from 'react-i18next'

const MAX_INVALID_PREVIEW = 25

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
  importedDatabase,
}: {
  importResult: ImportResult
  importedDatabase: ArtCharDatabase
}) {
  const { t } = useTranslation('settings')
  return (
    <CardThemed>
      <CardContent sx={{ py: 1 }}>
        <Typography>
          <Trans t={t} i18nKey="uploadCard.dbSource" />
          <strong> {source}</strong>
        </Typography>
      </CardContent>
      <Divider />
      <CardContent>
        <Grid container spacing={2}>
          <Grid container item spacing={2}>
            <Grid item flexGrow={1}>
              <MergeResult
                result={artifacts}
                dbTotal={importedDatabase.arts.values.length}
                type="arts"
              />
            </Grid>
            <Grid item flexGrow={1}>
              <MergeResult
                result={weapons}
                dbTotal={importedDatabase.weapons.values.length}
                type="weapons"
              />
            </Grid>
            <Grid item flexGrow={1}>
              <MergeResult
                result={characters}
                dbTotal={importedDatabase.chars.values.length}
                type="chars"
              />
            </Grid>
          </Grid>
          <Grid container item spacing={2}>
            <Grid item flexGrow={1}>
              <MergeResult
                result={teams}
                dbTotal={importedDatabase.teams.values.length}
                type="teams"
              />
            </Grid>
            <Grid item flexGrow={1}>
              <MergeResult
                result={teamChars}
                dbTotal={importedDatabase.teamChars.values.length}
                type="loadouts"
              />
            </Grid>
            <Grid item flexGrow={1}>
              <MergeResult
                result={builds}
                dbTotal={importedDatabase.builds.entries.length}
                type="builds"
              />
            </Grid>
            <Grid item flexGrow={1}>
              <MergeResult
                result={buildTcs}
                dbTotal={importedDatabase.buildTcs.entries.length}
                type="buildTcs"
              />
            </Grid>
          </Grid>
        </Grid>
      </CardContent>
    </CardThemed>
  )
}

function MergeResult({
  result,
  dbTotal,
  type,
}: {
  result: MergeResultCounter<unknown> | ImportResultCounter
  dbTotal: number
  type: string
}) {
  const { t } = useTranslation('settings')
  const total = result.import
  const invalidPreview =
    'invalid' in result && result.invalid?.length
      ? result.invalid.length > MAX_INVALID_PREVIEW
        ? `${JSON.stringify(result.invalid.slice(0, MAX_INVALID_PREVIEW), undefined, 2)}\n... (+${result.invalid.length - MAX_INVALID_PREVIEW} more)`
        : JSON.stringify(result.invalid, undefined, 2)
      : ''
  return (
    <CardThemed bgt="light">
      <CardContent sx={{ py: 1 }}>
        <Typography>
          <Trans t={t} i18nKey={`count.${type}`} /> {total}
        </Typography>
      </CardContent>
      <Divider />
      <CardContent>
        {'new' in result && (
          <Typography>
            <Trans t={t} i18nKey="count.new" />{' '}
            <strong>{result.new.length}</strong> / {total}
          </Typography>
        )}
        {'unchanged' in result && (
          <Typography>
            <Trans t={t} i18nKey="count.unchanged" />{' '}
            <strong>{result.unchanged.length}</strong> / {total}
          </Typography>
        )}
        {'upgraded' in result && (
          <Typography>
            <Trans t={t} i18nKey="count.upgraded" />{' '}
            <strong>{result.upgraded.length}</strong> / {total}
          </Typography>
        )}
        {'remove' in result && !!result.remove.length && (
          <Typography color="warning.main">
            <Trans t={t} i18nKey="count.removed" />{' '}
            <strong>{result.remove.length}</strong>
          </Typography>
        )}
        {'notInImport' in result && !!result.notInImport && (
          <Typography>
            <Trans t={t} i18nKey="count.notInImport" />{' '}
            <strong>{result.notInImport}</strong>
          </Typography>
        )}
        <Typography>
          <Trans t={t} i18nKey="count.dbTotal" />{' '}
          <strong>
            {'beforeImport' in result
              ? result.beforeImport
              : result.beforeMerge}
          </strong>{' '}
          -&gt; <strong>{dbTotal}</strong>
        </Typography>
        {'invalid' in result && !!result.invalid?.length && (
          <div>
            <Typography color="error.main">
              <Trans t={t} i18nKey="count.invalid" />{' '}
              <strong>{result.invalid.length}</strong> / {total}
            </Typography>
            <Box
              component="textarea"
              sx={{
                width: '100%',
                fontFamily: 'monospace',
                minHeight: '10em',
                resize: 'vertical',
              }}
              value={invalidPreview}
              disabled
            />
          </div>
        )}
      </CardContent>
    </CardThemed>
  )
}
