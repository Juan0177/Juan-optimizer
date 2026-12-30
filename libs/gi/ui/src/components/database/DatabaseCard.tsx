import {
  useDataEntryBase,
  useDataManagerKeys,
} from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import { AnvilIcon } from '@genshin-optimizer/common/svgicons'
import {
  CardHeaderCustom,
  CardThemed,
  ModalWrapper,
  TextFieldLazy,
} from '@genshin-optimizer/common/ui'
import {
  fileTime,
  range,
  shouldShowDevComponents,
} from '@genshin-optimizer/common/util'
import { type ArtCharDatabase, addDevData } from '@genshin-optimizer/gi/db'
import { DatabaseContext, useTeamCounts } from '@genshin-optimizer/gi/db-ui'
import { dateLocale } from '@genshin-optimizer/gi/i18n'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import { Delete, Download, ImportExport, Upload } from '@mui/icons-material'
import AddIcon from '@mui/icons-material/Add'
import CheckIcon from '@mui/icons-material/Check'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import EditIcon from '@mui/icons-material/Edit'
import PeopleIcon from '@mui/icons-material/People'
import PersonIcon from '@mui/icons-material/Person'
import StorageIcon from '@mui/icons-material/Storage'
import {
  Alert,
  Box,
  Button,
  type ButtonProps,
  Chip,
  CircularProgress,
  Divider,
  LinearProgress,
  Tooltip,
  Typography,
} from '@mui/material'
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { TeamIcon } from '../../consts'
import { useBusySignal } from '../../hooks/useAppBusy'
import { askConfirm } from '../Confirm'
import { UploadCard } from './UploadCard'

const nextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function')
      requestAnimationFrame(() => setTimeout(resolve, 0))
    else setTimeout(resolve, 0)
  })

/** So many databases have their card with nothing in them, too; the others once they are added */
const ALWAYS_SHOWN = 4
/** Nothing in it, and never named */
const isUnused = ({
  arts,
  builds,
  chars,
  dbIndex,
  dbMeta,
  teamChars,
  teams,
  weapons,
}: ArtCharDatabase) =>
  [arts, builds, chars, teamChars, teams, weapons].every(
    ({ keys }) => !keys.length
  ) && dbMeta.get().name === `Database ${dbIndex}`

/** Which databases are on the page. One that was stays until the page is left, also once emptied */
function useShown() {
  const { databases, database } = useContext(DatabaseContext)
  const [shown, setShown] = useState<readonly number[]>([])
  const all = range(0, databases.length - 1)
  const missing = all.filter(
    (i) =>
      !shown.includes(i) &&
      (i < ALWAYS_SHOWN || databases[i] === database || !isUnused(databases[i]))
  )
  const now = missing.length
    ? [...shown, ...missing].sort((a, b) => a - b)
    : shown
  if (now !== shown) setShown(now)
  const next = all.find((i) => !now.includes(i))
  return {
    shown: now,
    most: all.length,
    add:
      next === undefined
        ? undefined
        : () => setShown([...now, next].sort((a, b) => a - b)),
  }
}

/**
 * The databases: which one is in use, and what each holds. `readOnly` shows the ones with data, to
 * download or copy only. `isSynced`: what is changed here changes on the player's other devices too
 */
export function DatabaseCard({
  readOnly = false,
  isSynced = false,
}: {
  readOnly?: boolean
  isSynced?: boolean
}) {
  const { t } = useTranslation(['settings'])
  const titleId = useId()
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null)
  const { shown, most, add } = useShown()
  return (
    <CardThemed bgt="light" component="section" aria-labelledby={titleId}>
      <CardHeaderCustom
        avatar={<StorageIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
        title={
          <Box component="h2" id={titleId} sx={{ m: 0, font: 'inherit' }}>
            {t('DatabaseCard.title')}
          </Box>
        }
      />
      <Divider />
      {/* (over the line: nothing moves) */}
      <Box sx={{ position: 'relative' }}>
        {swappingIndex !== null && (
          <LinearProgress
            color="warning"
            sx={{ position: 'absolute', inset: '0 0 auto', height: 2 }}
          />
        )}
      </Box>
      <Box
        sx={{
          p: { xs: 1, sm: 2 },
          display: 'grid',
          gap: { xs: 1, sm: 2 },
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: 'repeat(2, minmax(0, 1fr))',
          },
          '& > :only-child': { gridColumn: '1 / -1' },
        }}
      >
        {shown.map((i) => (
          <DataCard
            key={i}
            index={i}
            readOnly={readOnly}
            isSynced={isSynced}
            swappingIndex={swappingIndex}
            setSwappingIndex={setSwappingIndex}
          />
        ))}
        {!readOnly && add && (
          <Button
            onClick={add}
            startIcon={<AddIcon />}
            sx={{
              // (beside the last one, where there is a place)
              gridColumn: { md: shown.length % 2 ? undefined : '1 / -1' },
              minHeight: 56,
              gap: 0.5,
              border: `1px dashed ${giTokens.hairlineStrong}`,
              color: 'text.secondary',
              bgcolor: 'transparent',
              boxShadow: 'none',
              '&:hover': {
                color: 'text.primary',
                bgcolor: 'action.hover',
                boxShadow: 'none',
              },
            }}
          >
            {t('DatabaseCard.add', 'Add a database')}
            <Box
              component="span"
              sx={{ fontVariantNumeric: 'tabular-nums', opacity: 0.75 }}
            >
              {`(${shown.length}/${most})`}
            </Box>
          </Button>
        )}
      </Box>
    </CardThemed>
  )
}

function DataCard({
  index,
  readOnly,
  isSynced,
  swappingIndex,
  setSwappingIndex,
}: {
  index: number
  readOnly: boolean
  isSynced: boolean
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
  const [failed, setFailed] = useState<'save' | 'download' | 'copy'>()
  const failedToSave = useCallback((e: unknown) => {
    console.error(e)
    setFailed('save')
  }, [])
  // (the copy button says so for a moment)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(id)
  }, [copied])
  const { t, i18n } = useTranslation(['settings'])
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
  useBusySignal(busyAction !== null || isThisSwapping || uploadBusy)
  const latestRef = useRef({ database, mainDB })
  latestRef.current = { database, mainDB }
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // (emptied: its name is back)
  const [emptied, setEmptied] = useState(0)
  const onRename = useCallback(
    (value: string) => {
      const name = value.trim()
      if (!name) return setEmptied((n) => n + 1)
      if (name === database.dbMeta.get().name) return
      database.dbMeta.set({ name, lastEdit: Date.now() })
      void database.toExtraLocalDBAsync().catch(failedToSave)
    },
    [database, failedToSave]
  )

  const copyToClipboard = useCallback(async () => {
    if (anyBusy) return
    setBusyAction('copy')
    setFailed(undefined)
    await nextPaint()
    try {
      await navigator.clipboard.writeText(JSON.stringify(database.exportGOOD()))
      countUse('export-data')
      setCopied(true)
    } catch (e) {
      console.error(e)
      setFailed('copy')
    } finally {
      setBusyAction(null)
    }
  }, [anyBusy, database, t])

  const onDelete = useCallback(async () => {
    if (anyBusy) return
    const counts = {
      characters: numChar.toLocaleString(),
      artifacts: numArt.toLocaleString(),
      weapons: numWeapon.toLocaleString(),
      teams: numTeams.toLocaleString(),
    }
    if (
      !(await askConfirm({
        title: t('DatabaseCard.deleteAsk.title', {
          defaultValue: 'Delete {{name}}?',
          name,
        }),
        detail: isSynced
          ? t('DatabaseCard.deleteAsk.detailSynced', {
              defaultValue:
                'It holds {{characters}} characters, {{artifacts}} artifacts, {{weapons}} weapons and {{teams}} teams. It is deleted on all the devices you sync with Google Drive, unless you disconnect this one first. You can bring it back for 30 days: Google Drive sync → Earlier versions.',
              ...counts,
            })
          : t('DatabaseCard.deleteAsk.detail', {
              defaultValue:
                'It holds {{characters}} characters, {{artifacts}} artifacts, {{weapons}} weapons and {{teams}} teams. They cannot be brought back: download the database first to keep a copy.',
              ...counts,
            }),
        action: t('DatabaseCard.deleteAsk.action', 'Delete database'),
        danger: true,
      }))
    )
      return
    setBusyAction('delete')
    setFailed(undefined)
    await nextPaint()
    if (!mountedRef.current || latestRef.current.database !== database) {
      if (mountedRef.current) setBusyAction(null)
      return
    }
    try {
      database.clear()
      await database.toExtraLocalDBAsync()
    } catch (e) {
      failedToSave(e)
    } finally {
      setBusyAction(null)
    }
  }, [
    anyBusy,
    database,
    failedToSave,
    isSynced,
    name,
    numArt,
    numChar,
    numTeams,
    numWeapon,
    t,
  ])

  const download = useCallback(async () => {
    if (anyBusy) return
    setBusyAction('download')
    setFailed(undefined)
    await nextPaint()
    try {
      const JSONStr = JSON.stringify(database.exportGOOD())
      const filename = `${name.trim().replaceAll(' ', '_')}_${fileTime()}.json`
      const blob = new Blob([JSONStr], {
        type: 'application/json;charset=utf-8',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.download = filename
      a.href = url
      document.body.appendChild(a)
      a.click()
      countUse('export-data')
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      console.error(e)
      setFailed('download')
    } finally {
      setBusyAction(null)
    }
  }, [anyBusy, database, name])

  const onSwap = useCallback(async () => {
    if (current || anyBusy) return
    setSwappingIndex(index)
    setFailed(undefined)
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
      countUse('switch-database')
    } catch (e) {
      failedToSave(e)
    } finally {
      setSwappingIndex(null)
    }
  }, [
    index,
    setDatabase,
    mainDB,
    current,
    database,
    anyBusy,
    setSwappingIndex,
    failedToSave,
  ])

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

  if (readOnly && !hasData && !current) return null
  const spinner = <CircularProgress size={16} color="inherit" />
  return (
    <CardThemed
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        containerType: 'inline-size',
        ...(current && {
          borderColor: theme.palette.success.main,
          boxShadow: `inset 0 0 0 1px ${theme.palette.success.main}`,
        }),
      })}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: { xs: 1.5, sm: 2 },
          py: 1.5,
        }}
      >
        {readOnly ? (
          <Typography noWrap sx={{ flexGrow: 1, fontWeight: 600 }}>
            {name}
          </Typography>
        ) : (
          <TextFieldLazy
            key={emptied}
            size="small"
            fullWidth
            value={name}
            onChange={onRename}
            inputProps={{
              'aria-label': t('DatabaseCard.name', 'Database name'),
            }}
            InputProps={{
              endAdornment: (
                <EditIcon
                  sx={{
                    fontSize: 16,
                    color: 'text.secondary',
                    '@container (max-width: 419.9px)': { display: 'none' },
                  }}
                />
              ),
            }}
            sx={{
              '& .MuiInputBase-root': {
                height: 36,
                pr: 1.25,
                fontSize: 15,
                fontWeight: 600,
              },
              '& .MuiInputBase-input': {
                pl: 1.25,
                pr: 0,
                textOverflow: 'ellipsis',
              },
            }}
          />
        )}
        {!current && !readOnly && (
          <Tooltip
            title={t(
              'DatabaseCard.swapTip',
              'Use this database: the one in use now is kept.'
            )}
          >
            <Box component="span" sx={{ flexShrink: 0 }}>
              <Button
                startIcon={isThisSwapping ? spinner : <ImportExport />}
                onClick={() => void onSwap()}
                color="warning"
                disabled={anyBusy}
                sx={{ height: 36, px: 1.5 }}
              >
                {t('DatabaseCard.button.swap')}
              </Button>
            </Box>
          </Tooltip>
        )}
        <Chip
          color={current ? 'success' : 'default'}
          label={
            current
              ? t('DatabaseCard.currentDB')
              : `${t('DatabaseCard.title')} ${database.dbIndex}`
          }
          sx={{ flexShrink: 0, fontWeight: 600 }}
        />
      </Box>
      <Divider />
      <Box
        sx={{
          flexGrow: 1,
          px: { xs: 1.5, sm: 2 },
          py: { xs: 1.5, sm: 2 },
          display: 'grid',
          gap: 2,
          alignContent: 'start',
          '@container (min-width: 560px)': {
            gridTemplateColumns: 'minmax(250px, 2fr) minmax(0, 3fr)',
            alignContent: 'stretch',
          },
        }}
      >
        <Counts>
          <dl>
            <Count icon={<PeopleIcon />} label={t('count.chars')} n={numChar} />
            <Count icon={<FlowerIcon />} label={t('count.arts')} n={numArt} />
            <Count
              icon={<AnvilIcon />}
              label={t('count.weapons')}
              n={numWeapon}
            />
          </dl>
          <dl>
            <Count
              icon={<TeamIcon />}
              label={t('count.teams')}
              n={numTeams}
              extra={
                numVersions
                  ? t('count.teamVersions', {
                      defaultValue_one: '+ {{count}} variant',
                      defaultValue_other: '+ {{count}} variants',
                      count: numVersions,
                    })
                  : undefined
              }
            />
            <Count
              icon={<PersonIcon />}
              label={t('count.loadouts')}
              n={numLoadouts}
            />
            <Count
              icon={<CheckroomIcon />}
              label={t('count.builds')}
              n={numBuilds}
            />
          </dl>
        </Counts>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              display: 'grid',
              gap: 1,
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            }}
          >
            <Action
              color="info"
              disabled={!hasData || anyBusy}
              onClick={() => void copyToClipboard()}
              startIcon={
                busyAction === 'copy' ? (
                  spinner
                ) : copied ? (
                  <CheckIcon />
                ) : (
                  <ContentPasteIcon />
                )
              }
            >
              {copied
                ? t('DatabaseCard.button.copied', 'Copied')
                : t('DatabaseCard.button.copy')}
            </Action>
            {!readOnly && (
              <Action
                color="info"
                disabled={anyBusy}
                onClick={onOpen}
                startIcon={<Upload />}
              >
                {t('DatabaseCard.button.upload')}
              </Action>
            )}
            <Action
              color="info"
              disabled={!hasData || anyBusy}
              onClick={() => void download()}
              startIcon={busyAction === 'download' ? spinner : <Download />}
            >
              {t('DatabaseCard.button.download')}
            </Action>
            {!readOnly && (
              <Action
                color="error"
                disabled={!hasData || anyBusy}
                onClick={() => void onDelete()}
                startIcon={busyAction === 'delete' ? spinner : <Delete />}
              >
                {t('DatabaseCard.button.delete')}
              </Action>
            )}
            {shouldShowDevComponents && !readOnly && (
              <Action
                color="warning"
                disabled={anyBusy}
                onClick={onAddDevData}
                sx={{ gridColumn: '1 / -1' }}
              >
                Add Dev Data
              </Action>
            )}
          </Box>
          {failed && (
            <Alert severity="error" onClose={() => setFailed(undefined)}>
              {failed === 'copy'
                ? t(
                    'DatabaseCard.failed.copy',
                    'The database couldn’t be copied. Try Download instead.'
                  )
                : failed === 'download'
                  ? t(
                      'DatabaseCard.failed.download',
                      'The database couldn’t be downloaded. Try Clipboard instead.'
                    )
                  : t(
                      'DatabaseCard.failed.save',
                      'This couldn’t be saved. Your browser may have no space left for this site.'
                    )}
            </Alert>
          )}
          {!!lastEdit && (
            <Typography
              noWrap
              align="center"
              sx={{ fontSize: 13, color: 'text.secondary' }}
            >
              {t('DatabaseCard.edited', {
                defaultValue: 'Edited {{when}}',
                when: new Date(lastEdit).toLocaleString(
                  dateLocale(i18n.language),
                  {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }
                ),
              })}
            </Typography>
          )}
        </Box>
      </Box>
      <ModalWrapper
        open={uploadOpen}
        onClose={uploadBusy ? undefined : onClose}
        containerProps={{ maxWidth: 'sm' }}
      >
        <UploadCard
          index={index}
          onReplace={onClose}
          onClose={onClose}
          onBusyChange={setUploadBusy}
        />
      </ModalWrapper>
    </CardThemed>
  )
}

function Action({ sx, ...props }: ButtonProps) {
  return (
    <Button
      fullWidth
      {...props}
      sx={{
        height: 36,
        px: 1,
        minWidth: 0,
        whiteSpace: 'nowrap',
        // (nothing to copy, download or delete: there, but quiet)
        '&.Mui-disabled': {
          bgcolor: 'transparent',
          boxShadow: (theme) => `inset 0 0 0 1px ${theme.palette.divider}`,
          color: 'text.disabled',
        },
        ...sx,
      }}
    />
  )
}

/** What a database holds, in two lists: one under the other, beside each other on a narrow card */
function Counts({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: 2,
        '& > dl': {
          m: 0,
          minWidth: 0,
          display: 'grid',
          gridTemplateColumns: 'auto auto minmax(0, 1fr)',
          alignContent: 'start',
          columnGap: 1.25,
        },
        '@container (max-width: 419.9px)': {
          columnGap: 1.5,
          '& > dl': { columnGap: 1 },
        },
        // (one table: the numbers of both stand under each other)
        '@container (min-width: 560px)': {
          gridTemplateColumns: 'auto auto minmax(0, 1fr)',
          alignContent: 'start',
          columnGap: 1.25,
          '& > dl': { display: 'contents' },
        },
      }}
    >
      {children}
    </Box>
  )
}
function Count({
  icon,
  label,
  n,
  extra,
}: {
  icon: ReactNode
  label: string
  n: number
  extra?: string
}) {
  return (
    <Box
      sx={{
        display: 'contents',
        '& > *': { height: 26, lineHeight: '26px', fontSize: 14, m: 0 },
      }}
    >
      <Box
        component="dt"
        sx={{
          gridColumn: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          color: 'text.secondary',
          whiteSpace: 'nowrap',
          '& svg': { fontSize: 18 },
          '@container (max-width: 419.9px)': { '& svg': { display: 'none' } },
        }}
      >
        {icon}
        {/* (the names' own colons: "Characters:") */}
        {label.replace(/\s*[:：]\s*$/, '')}
      </Box>
      <Box
        component="dd"
        sx={{
          gridColumn: 2,
          textAlign: 'right',
          fontWeight: 650,
          fontVariantNumeric: 'tabular-nums',
          color: n ? 'text.primary' : 'text.disabled',
        }}
      >
        {n.toLocaleString()}
      </Box>
      {extra && (
        <Box
          component="dd"
          title={extra}
          sx={{
            gridColumn: 3,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: 'text.secondary',
          }}
        >
          <Box
            component="span"
            sx={{ '@container (max-width: 419.9px)': { fontSize: 13 } }}
          >
            {extra}
          </Box>
        </Box>
      )}
    </Box>
  )
}
