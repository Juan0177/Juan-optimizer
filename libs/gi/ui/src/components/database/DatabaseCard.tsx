import {
  useDataEntryBase,
  useDataManagerKeys,
} from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  CardThemed,
  ModalWrapper,
  TextFieldLazy,
} from '@genshin-optimizer/common/ui'
import { range, shouldShowDevComponents } from '@genshin-optimizer/common/util'
import { addDevData } from '@genshin-optimizer/gi/db'
import { DatabaseContext, useTeamCounts } from '@genshin-optimizer/gi/db-ui'
import { Delete, Download, ImportExport, Upload } from '@mui/icons-material'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import {
  Box,
  Button,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  LinearProgress,
  Typography,
} from '@mui/material'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { UploadCard } from './UploadCard'

const nextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function')
      requestAnimationFrame(() => setTimeout(resolve, 0))
    else setTimeout(resolve, 0)
  })

export function DatabaseCard({ readOnly = false }: { readOnly?: boolean }) {
  const { t } = useTranslation(['settings'])
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null)
  return (
    <CardThemed bgt="light">
      <CardContent sx={{ py: 1 }}>
        <Typography variant="subtitle1">{t('DatabaseCard.title')}</Typography>
      </CardContent>
      <Divider />
      {swappingIndex !== null && <LinearProgress color="warning" />}
      <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Grid container spacing={2} columns={{ xs: 1, md: 2 }}>
          {range(0, 3).map((i) => (
            <Grid key={i} item xs={1}>
              <DataCard
                index={i}
                readOnly={readOnly}
                swappingIndex={swappingIndex}
                setSwappingIndex={setSwappingIndex}
              />
            </Grid>
          ))}
        </Grid>
      </CardContent>
    </CardThemed>
  )
}

function DataCard({
  index,
  readOnly,
  swappingIndex,
  setSwappingIndex,
}: {
  index: number
  readOnly: boolean
  swappingIndex: number | null
  setSwappingIndex: (index: number | null) => void
}) {
  const {
    databases,
    database: mainDB,
    setDatabase,
  } = useContext(DatabaseContext)
  const database = databases[index]
  const { name, lastEdit } = useDataEntryBase(database.dbMeta)

  const current = mainDB === database
  const [uploadOpen, onOpen, onClose] = useBoolState()
  const [uploadBusy, setUploadBusy] = useState(false)
  const [busyAction, setBusyAction] = useState<
    'delete' | 'download' | 'copy' | null
  >(null)
  const { t } = useTranslation(['settings'])
  const numChar = useDataManagerKeys(database.chars).length
  const numArt = useDataManagerKeys(database.arts).length
  const numWeapon = useDataManagerKeys(database.weapons).length
  const { teams: numTeams, versions: numVersions } = useTeamCounts(database)
  const numLoadouts = useDataManagerKeys(database.teamChars).length
  const numBuilds = useDataManagerKeys(database.builds).length
  const hasData = Boolean(
    numChar ||
      numArt ||
      numWeapon ||
      numTeams ||
      numVersions ||
      numLoadouts ||
      numBuilds
  )
  const isSwapping = swappingIndex !== null
  const isThisSwapping = swappingIndex === index
  const anyBusy = isSwapping || busyAction !== null
  const latestRef = useRef({ database, mainDB })
  latestRef.current = { database, mainDB }
  const mountedRef = useRef(true)
  useEffect(
    () => () => {
      mountedRef.current = false
    },
    []
  )

  const copyToClipboard = useCallback(async () => {
    if (anyBusy) return
    setBusyAction('copy')
    await nextPaint()
    try {
      await navigator.clipboard.writeText(JSON.stringify(database.exportGOOD()))
      alert(t('DatabaseCard.copied', 'Copied database to clipboard.'))
    } catch (e) {
      console.error(e)
    } finally {
      setBusyAction(null)
    }
  }, [anyBusy, database, t])

  const onDelete = useCallback(async () => {
    if (anyBusy) return
    if (
      !window.confirm(
        t('DatabaseCard.deleteConfirm', {
          defaultValue: 'Are you sure you want to delete "{{name}}"?',
          name,
        })
      )
    )
      return
    setBusyAction('delete')
    await nextPaint()
    if (!mountedRef.current || latestRef.current.database !== database) {
      if (mountedRef.current) setBusyAction(null)
      return
    }
    try {
      database.clear()
      await database.toExtraLocalDBAsync()
    } catch (e) {
      console.error('Failed to delete database', e)
    } finally {
      setBusyAction(null)
    }
  }, [anyBusy, database, name, t])

  const download = useCallback(async () => {
    if (anyBusy) return
    setBusyAction('download')
    await nextPaint()
    try {
      const date = new Date()
      const dateStr = date
        .toISOString()
        .split('.')[0]
        .replace('T', '_')
        .replaceAll(':', '-')
      const JSONStr = JSON.stringify(database.exportGOOD())
      const filename = `${name.trim().replaceAll(' ', '_')}_${dateStr}.json`
      const blob = new Blob([JSONStr], {
        type: 'application/json;charset=utf-8',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.download = filename
      a.href = url
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      console.error('Failed to download database', e)
    } finally {
      setBusyAction(null)
    }
  }, [anyBusy, database, name])

  const onSwap = useCallback(async () => {
    if (current || anyBusy) return
    setSwappingIndex(index)
    await nextPaint()
    try {
      await mainDB.toExtraLocalDBAsync()
      if (
        !mountedRef.current ||
        latestRef.current.mainDB !== mainDB ||
        latestRef.current.database !== database
      )
        return
      database.swapStorage(mainDB)
      setDatabase(index, database)
    } catch (e) {
      console.error('Failed to swap database', e)
    } finally {
      setSwappingIndex(null)
    }
  }, [index, setDatabase, mainDB, current, database, anyBusy, setSwappingIndex])

  const onAddDevData = useCallback(() => {
    if (
      !window.confirm(
        `Add ${1000} 5-star artifacts (Lv.20) and all 5-star weapons (max level) to "${name}"?`
      )
    )
      return
    const { artsAdded, weaponsAdded } = addDevData(database)
    alert(`Added ${artsAdded} artifacts and ${weaponsAdded} weapons.`)
  }, [database, name])

  return (
    <CardThemed
      sx={{
        height: '100%',
        boxShadow: current ? '0px 0px 0px 2px green inset' : undefined,
      }}
    >
      <CardContent
        sx={{
          display: 'flex',
          gap: 1,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <TextFieldLazy
          size="small"
          fullWidth
          value={name}
          // juanlab: etichetta per gli screen reader (WCAG 1.3.1 / 4.1.2)
          inputProps={{ 'aria-label': t('ui:dbName', 'Database name') }}
          sx={{ borderRadius: 1, px: 1, flexGrow: 1 }}
          onChange={(name) => {
            database.dbMeta.set({ name })
            void database.toExtraLocalDBAsync().catch(console.error)
          }}
        />
        {!current && (
          <Button
            startIcon={
              isThisSwapping ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <ImportExport />
              )
            }
            onClick={() => void onSwap()}
            color="warning"
            disabled={readOnly || anyBusy}
          >
            {t('DatabaseCard.button.swap')}
          </Button>
        )}
        <Chip
          color={current ? 'success' : 'secondary'}
          label={
            current
              ? t('DatabaseCard.currentDB')
              : `${t('DatabaseCard.title')} ${database.dbIndex}`
          }
        />
      </CardContent>
      <Divider />
      <CardContent>
        <Box display="flex" gap={2}>
          <Box flexGrow={1}>
            <Typography noWrap>
              <Trans t={t} i18nKey="count.chars" /> <strong>{numChar}</strong>
            </Typography>
            <Typography noWrap>
              <Trans t={t} i18nKey="count.arts" /> <strong>{numArt}</strong>
            </Typography>
            <Typography noWrap>
              <Trans t={t} i18nKey="count.weapons" />{' '}
              <strong>{numWeapon}</strong>
            </Typography>
            <Typography noWrap>
              <Trans t={t} i18nKey="count.teams" /> <strong>{numTeams}</strong>
              {!!numVersions && (
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {' '}
                  {t('count.teamVersions', {
                    defaultValue_one: '+ {{count}} version',
                    defaultValue_other: '+ {{count}} versions',
                    count: numVersions,
                  })}
                </Box>
              )}
            </Typography>
            <Typography noWrap>
              <Trans t={t} i18nKey="count.loadouts" />{' '}
              <strong>{numLoadouts}</strong>
            </Typography>
            <Typography noWrap>
              <Trans t={t} i18nKey="count.builds" />{' '}
              <strong>{numBuilds}</strong>
            </Typography>
          </Box>
          <Box>
            <Grid container spacing={1} columns={{ xs: 2 }}>
              <Grid item xs={1}>
                <Button
                  fullWidth
                  disabled={!hasData || anyBusy}
                  color="info"
                  onClick={() => void copyToClipboard()}
                  startIcon={
                    busyAction === 'copy' ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <ContentPasteIcon />
                    )
                  }
                >
                  <Trans t={t} i18nKey="DatabaseCard.button.copy" />
                </Button>
              </Grid>
              <Grid item xs={1}>
                <ModalWrapper
                  open={uploadOpen}
                  onClose={uploadBusy ? undefined : onClose}
                >
                  <UploadCard
                    index={index}
                    onReplace={onClose}
                    onBusyChange={setUploadBusy}
                  />
                </ModalWrapper>
                <Button
                  fullWidth
                  component="span"
                  color="info"
                  startIcon={<Upload />}
                  onClick={onOpen}
                  disabled={readOnly || anyBusy}
                >
                  {t('DatabaseCard.button.upload')}
                </Button>
              </Grid>
              <Grid item xs={1}>
                <Button
                  fullWidth
                  disabled={!hasData || anyBusy}
                  onClick={() => void download()}
                  startIcon={
                    busyAction === 'download' ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <Download />
                    )
                  }
                >
                  {t('DatabaseCard.button.download')}
                </Button>
              </Grid>
              <Grid item xs={1}>
                <Button
                  fullWidth
                  disabled={!hasData || readOnly || anyBusy}
                  color="error"
                  onClick={() => void onDelete()}
                  startIcon={
                    busyAction === 'delete' ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <Delete />
                    )
                  }
                >
                  {t('DatabaseCard.button.delete')}
                </Button>
              </Grid>
              {shouldShowDevComponents && (
                <Grid item xs={2}>
                  <Button
                    fullWidth
                    color="warning"
                    disabled={readOnly || anyBusy}
                    onClick={onAddDevData}
                  >
                    Add Dev Data
                  </Button>
                </Grid>
              )}
            </Grid>
            {!!lastEdit && (
              <Typography noWrap align="center" style={{ paddingTop: '1.5em' }}>
                <strong>{new Date(lastEdit).toLocaleString()}</strong>
              </Typography>
            )}
          </Box>
        </Box>
      </CardContent>
    </CardThemed>
  )
}
