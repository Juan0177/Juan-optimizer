import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { CardThemed } from '@genshin-optimizer/common/ui'
import type {
  ArtCharDatabase,
  ImportProgress,
  ImportProgressStage,
  ImportResult,
} from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import {
  CheckBox,
  CheckBoxOutlineBlank,
  Close,
  FileOpen,
} from '@mui/icons-material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import TextSnippetIcon from '@mui/icons-material/TextSnippet'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import {
  Alert,
  Box,
  Button,
  CardContent,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  styled,
  Tooltip,
  Typography,
} from '@mui/material'
import type {
  ChangeEventHandler,
  ClipboardEventHandler,
  DragEventHandler,
} from 'react'
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { EnkaUidImport } from '../../juanlab/EnkaUidImport' // juanlab
import { GcwebSettingsBox } from '../../juanlab/GcwebLink' // juanlab
import { GOODUploadInfo } from './UploadSummary'

const InvisInput = styled('input')({
  display: 'none',
})

/** Pastes larger than this skip the DOM textarea so multi-MB JSON never stalls layout. */
const LARGE_TEXT_THRESHOLD = 64 * 1024

type LoadedSource =
  | { kind: 'file'; name: string; size: number; text: string }
  | { kind: 'paste'; size: number; text: string }

type WorkProgress = {
  label: string
  detail?: string
  percent?: number
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const nextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function')
      requestAnimationFrame(() => setTimeout(resolve, 0))
    else setTimeout(resolve, 0)
  })

const STAGE_DEFAULTS: Record<ImportProgressStage, string> = {
  characters: 'Importing characters…',
  weapons: 'Importing weapons…',
  artifacts: 'Importing artifacts…',
  builds: 'Importing builds and loadouts…',
  teams: 'Importing teams…',
  settings: 'Finalizing settings…',
}

export function UploadCard({
  index,
  onReplace,
  onBusyChange,
  initialUid, // juanlab: UID scritto nella home, caricato subito
  initialData, // juanlab: build arrivata da gc-web, gia in formato GOOD
}: {
  index: number
  onReplace: () => void
  onBusyChange?: (busy: boolean) => void
  initialUid?: string
  initialData?: { json: string; label: string }
}) {
  const { databases } = useContext(DatabaseContext)
  const database = databases[index]
  const { t } = useTranslation('settings')

  const [source, setSource] = useState<LoadedSource | null>(
    // juanlab: la build da gc-web si carica come un file gia letto
    initialData
      ? {
          kind: 'file',
          name: initialData.label,
          size: initialData.json.length,
          text: initialData.json,
        }
      : null
  )
  const [pasteText, setPasteText] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [readProgress, setReadProgress] = useState<WorkProgress | null>(null)
  const [parseState, setParseState] = useState<{
    parsed?: Parameters<ArtCharDatabase['importGOOD']>[0]
    error?: string
    parsing: boolean
  }>({ parsing: false })
  const [importState, setImportState] = useState<{
    importResult?: ImportResult
    importedDatabase?: ArtCharDatabase
    ready: boolean
    error?: string
    progress: WorkProgress | null
  }>({ ready: false, progress: null })
  const [committing, setCommitting] = useState<WorkProgress | null>(null)
  const [commitError, setCommitError] = useState('')

  const [keepWepArtiNotInImport, setKeepWepArtiNotInImport] = useState(
    !!initialData // juanlab: una build da gc-web non cancella il resto dell'inventario
  )
  const [keepCharNotInImport, setKeepCharNotInImport] = useState(true)
  const [ignoreDups, setIgnoreDups] = useState(false)

  const fileReadIdRef = useRef(0)
  const activeReaderRef = useRef<FileReader | null>(null)

  const rawText = source ? source.text : pasteText
  const hasInput =
    Boolean(source) || Boolean(pasteText) || Boolean(readProgress)

  useEffect(() => {
    onBusyChange?.(Boolean(committing))
    return () => {
      onBusyChange?.(false)
    }
  }, [committing, onBusyChange])

  useEffect(
    () => () => {
      activeReaderRef.current?.abort()
    },
    []
  )

  // Stage 1: parse the JSON once per loaded source (debounced for manual typing).
  useEffect(() => {
    setCommitError('')
    if (!rawText) {
      setParseState(
        source
          ? { parsing: false, error: t('uploadCard.error.jsonParse') }
          : { parsing: false }
      )
      return
    }
    let cancelled = false
    const delay = source ? 0 : 150
    setParseState({ parsing: true })

    const timer = setTimeout(() => {
      void (async () => {
        await nextPaint()
        if (cancelled) return
        let parsed: unknown
        try {
          parsed = JSON.parse(rawText)
        } catch {
          if (!cancelled)
            setParseState({
              parsing: false,
              error: t('uploadCard.error.jsonParse'),
            })
          return
        }
        if (
          typeof parsed !== 'object' ||
          parsed === null ||
          Array.isArray(parsed)
        ) {
          if (!cancelled)
            setParseState({
              parsing: false,
              error: t('uploadCard.error.jsonParse'),
            })
          return
        }
        const record = parsed as Record<string, unknown>
        if (record['format'] !== 'GOOD') {
          if (!cancelled)
            setParseState({
              parsing: false,
              error: t('uploadCard.error.unknown'),
            })
          return
        }
        if (!cancelled) {
          setParseState({
            parsing: false,
            parsed: parsed as Parameters<ArtCharDatabase['importGOOD']>[0],
          })
        }
      })()
    }, delay)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [rawText, source, t])

  // Stage 2: run chunked async GOOD import whenever parsed JSON or merge toggles change.
  const parsedGood = parseState.parsed
  const isCommitting = Boolean(committing)
  useEffect(() => {
    if (isCommitting) return
    if (!parsedGood) {
      setImportState({ ready: false, progress: null })
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    let cancelled = false

    setImportState((prev) => ({
      importResult: prev.importResult,
      importedDatabase: prev.importedDatabase,
      ready: false,
      progress: {
        label: t('uploadCard.status.importing', 'Processing database…'),
        percent: 0,
      },
    }))

    void (async () => {
      await nextPaint()
      if (cancelled || signal.aborted) return
      try {
        const importedDatabase = database.clone()
        const onProgress = ({
          stage,
          current,
          total,
          percent,
        }: ImportProgress) => {
          if (cancelled || signal.aborted) return
          const label = t(
            `uploadCard.status.stage.${stage}`,
            STAGE_DEFAULTS[stage]
          )
          const detail =
            total > 1
              ? `${current.toLocaleString()} / ${total.toLocaleString()}`
              : undefined
          setImportState((prev) => ({
            ...prev,
            progress: { label, detail, percent },
          }))
        }
        const importResult = await importedDatabase.importGOODAsync(
          parsedGood,
          keepWepArtiNotInImport,
          keepCharNotInImport,
          ignoreDups,
          { signal, onProgress }
        )
        if (cancelled || signal.aborted) return
        if (!importResult) {
          setImportState({
            ready: false,
            progress: null,
            error: t('uploadCard.error.goInvalid'),
          })
          return
        }
        setImportState({
          importResult,
          importedDatabase,
          ready: true,
          progress: null,
        })
      } catch (err: unknown) {
        if (cancelled || signal.aborted) return
        const message =
          err instanceof Error && err.message
            ? err.message
            : t('uploadCard.error.goInvalid')
        setImportState({ ready: false, progress: null, error: message })
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [
    parsedGood,
    database,
    keepWepArtiNotInImport,
    keepCharNotInImport,
    ignoreDups,
    isCommitting,
    t,
  ])

  const clearInput = useCallback(() => {
    fileReadIdRef.current++
    activeReaderRef.current?.abort()
    activeReaderRef.current = null
    setReadProgress(null)
    setSource(null)
    setPasteText('')
    setCommitError('')
    setParseState({ parsing: false })
    setImportState({ ready: false, progress: null })
  }, [])

  const reset = useCallback(() => {
    clearInput()
    setCommitting(null)
    onReplace()
  }, [clearInput, onReplace])

  const loadFile = useCallback(
    (file: File | undefined) => {
      if (!file || committing) return
      const readId = ++fileReadIdRef.current
      activeReaderRef.current?.abort()

      const reader = new FileReader()
      activeReaderRef.current = reader
      setPasteText('')
      setSource(null)
      setParseState({ parsing: false })
      setImportState({ ready: false, progress: null })
      setReadProgress({
        label: t('uploadCard.status.reading', 'Reading file…'),
        detail: `${file.name} (${formatBytes(file.size)})`,
        percent: 0,
      })

      reader.onprogress = (ev) => {
        if (fileReadIdRef.current !== readId) return
        if (ev.lengthComputable && ev.total > 0) {
          setReadProgress({
            label: t('uploadCard.status.reading', 'Reading file…'),
            detail: `${file.name} (${formatBytes(file.size)})`,
            percent: Math.min(100, Math.round((ev.loaded / ev.total) * 100)),
          })
        }
      }
      reader.onerror = () => {
        if (fileReadIdRef.current !== readId) return
        activeReaderRef.current = null
        setReadProgress(null)
        setParseState({
          parsing: false,
          error: t(
            'uploadCard.error.fileRead',
            'Unable to read the selected file.'
          ),
        })
      }
      reader.onload = () => {
        if (fileReadIdRef.current !== readId) return
        activeReaderRef.current = null
        const text = typeof reader.result === 'string' ? reader.result : ''
        setReadProgress(null)
        setSource({ kind: 'file', name: file.name, size: file.size, text })
      }
      reader.readAsText(file)
    },
    [committing, t]
  )

  const onUpload: ChangeEventHandler<HTMLInputElement> = (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // reset so the same file can be uploaded again
    loadFile(file)
  }

  const onDrop: DragEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    loadFile(file)
  }

  const onPaste: ClipboardEventHandler<HTMLTextAreaElement> = (e) => {
    const pasted = e.clipboardData?.getData('text')
    if (pasted && pasted.length > LARGE_TEXT_THRESHOLD) {
      e.preventDefault()
      setPasteText('')
      setSource({ kind: 'paste', size: pasted.length, text: pasted })
    }
  }

  const activeProgress = useMemo<WorkProgress | null>(() => {
    if (committing) return committing
    if (readProgress) return readProgress
    if (parseState.parsing)
      return {
        label: t('uploadCard.status.parsing', 'Parsing JSON…'),
      }
    return importState.progress
  }, [committing, readProgress, parseState.parsing, importState.progress, t])

  const errorMsg = commitError || parseState.error || importState.error || ''
  const isBusy = Boolean(committing)
  const isProcessing = Boolean(activeProgress)
  const { importResult, importedDatabase } = importState

  const displayLabel = source
    ? source.kind === 'file'
      ? `${source.name} (${formatBytes(source.size)})`
      : `${t('uploadCard.pastedData', 'Pasted JSON')} (${formatBytes(source.size)})`
    : ''

  return (
    <CardThemed
      bgt="light"
      onDragOver={(e) => {
        e.preventDefault()
        if (!isBusy) setIsDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setIsDragging(false)
      }}
      onDrop={onDrop}
      sx={{
        height: '100%',
        outline: isDragging ? '2px dashed' : undefined,
        outlineColor: isDragging ? 'info.main' : undefined,
        outlineOffset: -2,
      }}
    >
      <CardContent sx={{ py: 1 }}>
        <Trans t={t} i18nKey="settings:uploadCard.title" />
      </CardContent>
      <CardContent>
        {/* juanlab: import dalla vetrina di Enka o da Akasha; i pezzi non importati restano nel database */}
        <EnkaUidImport
          index={index}
          initialUid={initialUid}
          onClose={onReplace}
        />
        <GcwebSettingsBox />
        <Grid container spacing={2} sx={{ mb: 1 }} alignItems="center">
          <Grid item>
            <label htmlFor={`icon-button-file-${index}`}>
              <InvisInput
                accept=".json"
                id={`icon-button-file-${index}`}
                type="file"
                disabled={isBusy}
                onChange={onUpload}
              />
              <Button
                component="span"
                color="info"
                disabled={isBusy}
                startIcon={<FileOpen />}
              >
                {t('uploadCard.buttons.open')}
              </Button>
            </label>
          </Grid>
          <Grid item flexGrow={1} sx={{ minWidth: 0 }}>
            <CardThemed
              sx={{
                px: 2,
                py: 0.75,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Typography noWrap>
                {displayLabel ? (
                  <span>
                    <TextSnippetIcon {...iconInlineProps} /> {displayLabel}
                  </span>
                ) : (
                  <span>
                    <ArrowBackIcon {...iconInlineProps} />{' '}
                    <Trans t={t} i18nKey="settings:uploadCard.hint" />
                  </span>
                )}
              </Typography>
              {hasInput && !isBusy && (
                <Tooltip title={t('uploadCard.buttons.clear', 'Clear')}>
                  <IconButton
                    size="small"
                    aria-label={t('uploadCard.buttons.clear', 'Clear')}
                    onClick={clearInput}
                  >
                    <Close fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </CardThemed>
          </Grid>
        </Grid>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 1.5 }}>
          <Tooltip
            title={
              <Typography>
                {ignoreDups
                  ? t('uploadCard.tooltip.ignoreDup')
                  : t('uploadCard.tooltip.detectdup')}
              </Typography>
            }
            placement="top"
            arrow
          >
            <Box sx={{ flexGrow: 1, flexBasis: '10em' }}>
              <Button
                fullWidth
                disabled={!hasInput || isBusy}
                color={ignoreDups ? 'primary' : 'success'}
                onClick={() => setIgnoreDups(!ignoreDups)}
                startIcon={ignoreDups ? <CheckBoxOutlineBlank /> : <CheckBox />}
              >
                {t('uploadCard.buttons.detectDups')}
              </Button>
            </Box>
          </Tooltip>
          <Tooltip
            title={
              <Typography>
                {keepWepArtiNotInImport
                  ? t('uploadCard.tooltip.keepWepArtiNotInImport')
                  : t('uploadCard.tooltip.delWepArtiNotInImport')}
              </Typography>
            }
            placement="top"
            arrow
          >
            <Box sx={{ flexGrow: 1, flexBasis: '10em' }}>
              <Button
                fullWidth
                disabled={!hasInput || isBusy}
                color={keepWepArtiNotInImport ? 'primary' : 'success'}
                onClick={() =>
                  setKeepWepArtiNotInImport(!keepWepArtiNotInImport)
                }
                startIcon={
                  keepWepArtiNotInImport ? (
                    <CheckBoxOutlineBlank />
                  ) : (
                    <CheckBox />
                  )
                }
              >
                {t('uploadCard.buttons.delWepArtiNotInImport')}
              </Button>
            </Box>
          </Tooltip>
          <Tooltip
            title={
              <Typography>
                {keepCharNotInImport
                  ? t('uploadCard.tooltip.keepCharNotInImport')
                  : t('uploadCard.tooltip.delCharNotInImport')}
              </Typography>
            }
            placement="top"
            arrow
          >
            <Box sx={{ flexGrow: 1, flexBasis: '10em' }}>
              <Button
                fullWidth
                disabled={!hasInput || isBusy}
                color={keepCharNotInImport ? 'primary' : 'success'}
                onClick={() => setKeepCharNotInImport(!keepCharNotInImport)}
                startIcon={
                  keepCharNotInImport ? <CheckBoxOutlineBlank /> : <CheckBox />
                }
              >
                {t('uploadCard.buttons.delCharNotInImport')}
              </Button>
            </Box>
          </Tooltip>
        </Box>
        {!source && (
          <>
            <Typography gutterBottom variant="caption" display="block">
              <Trans t={t} i18nKey="settings:uploadCard.hintPaste" />
            </Typography>
            <Box
              component="textarea"
              disabled={isBusy}
              sx={{
                width: '100%',
                fontFamily: 'monospace',
                minHeight: '8em',
                mb: 2,
                resize: 'vertical',
              }}
              value={pasteText}
              onPaste={onPaste}
              onChange={(e) => setPasteText(e.target.value)}
            />
          </>
        )}
        {activeProgress && (
          <CardThemed sx={{ mb: 2 }}>
            <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 1,
                  mb: 0.75,
                }}
              >
                <Typography variant="body2" fontWeight={600}>
                  {activeProgress.label}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {[
                    activeProgress.detail,
                    activeProgress.percent !== undefined
                      ? `${activeProgress.percent}%`
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              </Box>
              <LinearProgress
                variant={
                  activeProgress.percent !== undefined
                    ? 'determinate'
                    : 'indeterminate'
                }
                value={activeProgress.percent}
                color="info"
                sx={{ height: 6, borderRadius: 3 }}
              />
            </CardContent>
          </CardThemed>
        )}
        {errorMsg && !activeProgress && (
          <Alert severity="error" sx={{ mb: 1 }}>
            {errorMsg}
          </Alert>
        )}
        {importResult && importedDatabase && (
          <Box
            sx={{
              opacity: isProcessing ? 0.6 : 1,
              transition: 'opacity 150ms',
            }}
          >
            <GOODUploadInfo
              importResult={importResult}
              importedDatabase={importedDatabase}
            />
          </Box>
        )}
      </CardContent>
      <GOUploadAction
        index={index}
        importedDatabase={importedDatabase}
        committing={Boolean(committing)}
        disabled={isProcessing || !importState.ready || !importedDatabase}
        onCommitProgress={setCommitting}
        onCommitError={setCommitError}
        reset={reset}
      />
    </CardThemed>
  )
}

function GOUploadAction({
  index,
  importedDatabase,
  committing,
  disabled,
  onCommitProgress,
  onCommitError,
  reset,
}: {
  index: number
  importedDatabase?: ArtCharDatabase
  committing: boolean
  disabled: boolean
  onCommitProgress: (progress: WorkProgress | null) => void
  onCommitError: (error: string) => void
  reset: () => void
}) {
  const { databases, setDatabase } = useContext(DatabaseContext)
  const database = databases[index]
  const { t } = useTranslation('settings')
  const latestDbRef = useRef(database)
  latestDbRef.current = database
  const mountedRef = useRef(true)
  useEffect(
    () => () => {
      mountedRef.current = false
    },
    []
  )

  const replaceDB = useCallback(async () => {
    if (!importedDatabase || committing) return
    onCommitError('')
    onCommitProgress({
      label: t('uploadCard.status.updating', 'Updating database…'),
      percent: 30,
    })
    await nextPaint()
    if (!mountedRef.current || latestDbRef.current !== database) {
      if (mountedRef.current) onCommitProgress(null)
      return
    }
    try {
      importedDatabase.takeStorageFrom(database)
      setDatabase(index, importedDatabase)
    } catch (err) {
      console.error('Failed to replace database', err)
      if (mountedRef.current) {
        onCommitProgress(null)
        onCommitError(
          err instanceof Error && err.message
            ? err.message
            : t('uploadCard.error.goInvalid')
        )
      }
      return
    }
    if (mountedRef.current) {
      onCommitProgress({
        label: t('uploadCard.status.savingBackup', 'Saving backup…'),
        percent: 70,
      })
      await nextPaint()
    }
    try {
      await importedDatabase.toExtraLocalDBAsync()
    } catch (err) {
      console.error('Failed to save database backup copy', err)
    }
    if (mountedRef.current) reset()
  }, [
    committing,
    database,
    importedDatabase,
    index,
    onCommitError,
    onCommitProgress,
    reset,
    setDatabase,
    t,
  ])

  return (
    <>
      <Divider />
      <CardContent sx={{ py: 1 }}>
        <Button
          color={importedDatabase ? 'success' : 'error'}
          disabled={disabled || committing}
          onClick={() => void replaceDB()}
          startIcon={
            committing ? (
              <CircularProgress size={16} color="inherit" />
            ) : (
              <UploadFileIcon />
            )
          }
        >
          <Trans t={t} i18nKey="settings:uploadCard.replaceDatabase" />
        </Button>
      </CardContent>
    </>
  )
}
