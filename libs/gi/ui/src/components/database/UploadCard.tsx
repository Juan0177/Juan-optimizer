import { CardThemed } from '@genshin-optimizer/common/ui'
import type {
  ArtCharDatabase,
  DBImportOptions,
  ImportProgress,
  ImportProgressStage,
  ImportResult,
  MergeResultCounter,
} from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import { htmlLang } from '@genshin-optimizer/gi/i18n'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import { Close, FileOpen } from '@mui/icons-material'
import TextSnippetIcon from '@mui/icons-material/TextSnippet'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import {
  Alert,
  AlertTitle,
  alpha,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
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
  ReactNode,
} from 'react'
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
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

const removalKinds = ['weapons', 'artifacts', 'characters'] as const
type RemovalKind = (typeof removalKinds)[number]
type Removals = Record<RemovalKind, number>

/**
 * Per kind, the database's items the file does not have: those the update removes, or would
 * remove with its option on (none when the file has none of the kind, or without dupe detection)
 */
function notInFile({
  weapons,
  artifacts,
  characters,
  keepWepArtiNotInImport,
  keepCharNotInImport,
  ignoreDups,
}: ImportResult): Removals {
  const missing = (counter: MergeResultCounter<unknown>, keep: boolean) =>
    ignoreDups || !counter.import
      ? 0
      : keep
        ? counter.notInImport
        : counter.remove.length
  return {
    weapons: missing(weapons, keepWepArtiNotInImport),
    artifacts: missing(artifacts, keepWepArtiNotInImport),
    characters: missing(characters, keepCharNotInImport),
  }
}

function removed(result: ImportResult): Removals {
  const missing = notInFile(result)
  const keepGear = result.keepWepArtiNotInImport
  return {
    weapons: keepGear ? 0 : missing.weapons,
    artifacts: keepGear ? 0 : missing.artifacts,
    characters: result.keepCharNotInImport ? 0 : missing.characters,
  }
}

/** Of a file not looked at yet: it has most of the gear and of the characters */
const wholeFile = { gear: false, chars: false }

/** Gear kinds of which the file lacks more than half of the database: a partial inventory */
function partialKinds(result: ImportResult, missing: Removals) {
  return (['weapons', 'artifacts'] as const).filter(
    (kind) => missing[kind] * 2 > result[kind].beforeMerge
  )
}

export function UploadCard({
  index,
  onReplace,
  onClose,
  onBusyChange,
  initialUid, // juanlab: UID scritto nella home, caricato subito
  initialData, // juanlab: build arrivata da gc-web, gia in formato GOOD
}: {
  index: number
  onReplace: () => void
  onClose?: () => void
  onBusyChange?: (busy: boolean) => void
  initialUid?: string
  initialData?: { json: string; label: string }
}) {
  const { databases } = useContext(DatabaseContext)
  const database = databases[index]
  const { t } = useTranslation('settings')

  const pasteId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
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
    /** One team's export (Export team): it belongs in Teams → Import team */
    teamFile?: boolean
    parsing: boolean
  }>({ parsing: false })
  const [importState, setImportState] = useState<{
    importResult?: ImportResult
    importedDatabase?: ArtCharDatabase
    /** `changes` of the database when it was copied for the import */
    changes?: number
    ready: boolean
    error?: string
    progress: WorkProgress | null
  }>({ ready: false, progress: null })
  const [committing, setCommitting] = useState<WorkProgress | null>(null)
  const [commitError, setCommitError] = useState('')

  /** The options as last used on this database */
  const [remembered] = useState(() => database.dbMeta.get().importOptions ?? {})
  /**
   * The player's choice for this file; until then it follows the file (`partialFile`). Only a
   * choice to keep is remembered: a partial file must never delete for what was chosen for another
   */
  const rememberedDelWepArti = remembered.keepGear ? false : undefined
  const [delWepArtiChoice, setDelWepArtiChoice] = useState<boolean | undefined>(
    rememberedDelWepArti
  )
  const [partialFile, setPartialFile] = useState(wholeFile)
  const autoWepArti = delWepArtiChoice === undefined
  // juanlab: una build da gc-web non cancella il resto dell'inventario (finché non si sceglie)
  const keepWepArtiNotInImport = autoWepArti
    ? partialFile.gear || !!initialData
    : !delWepArtiChoice
  /** The player's choice; until then the one remembered, if the file has most characters */
  const [delCharChoice, setDelCharChoice] = useState<boolean>()
  const autoDelChar = delCharChoice === undefined && !!remembered.deleteChars
  const keepCharNotInImport = autoDelChar ? partialFile.chars : !delCharChoice
  const [ignoreDups, setIgnoreDups] = useState(!!remembered.ignoreDups)
  const [keepEquipped, setKeepEquipped] = useState(!!remembered.keepEquipped)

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
            setParseState(
              Array.isArray(record['loadoutData'])
                ? {
                    parsing: false,
                    error: t(
                      'uploadCard.error.teamFile',
                      'This is a team’s file, not a database backup. Import it in Teams → Import team.'
                    ),
                    teamFile: true,
                  }
                : { parsing: false, error: t('uploadCard.error.unknown') }
            )
          return
        }
        if (!cancelled) {
          setDelWepArtiChoice(rememberedDelWepArti)
          setPartialFile(wholeFile)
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
  }, [rawText, source, rememberedDelWepArti, t])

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
        const { changes } = database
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
          { signal, onProgress, keepEquipped }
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
        const missing = notInFile(importResult)
        const partial = {
          gear: partialKinds(importResult, missing).length > 0,
          chars: missing.characters * 2 > importResult.characters.beforeMerge,
        }
        if (
          (autoWepArti &&
            (partial.gear || !!initialData) !== keepWepArtiNotInImport) ||
          (autoDelChar && partial.chars !== keepCharNotInImport)
        ) {
          setPartialFile(partial)
          return
        }
        setImportState({
          importResult,
          importedDatabase,
          changes,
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
    autoWepArti,
    initialData,
    autoDelChar,
    keepWepArtiNotInImport,
    keepCharNotInImport,
    ignoreDups,
    keepEquipped,
    isCommitting,
    t,
  ])

  /** The import, done anew where the database changed since (a search saved its result) */
  const latestImport = useMemo(() => {
    const { importedDatabase, changes } = importState
    if (!parsedGood || !importedDatabase) return undefined
    return () => {
      if (changes === database.changes) return importedDatabase
      const copy = database.clone()
      copy.importGOOD(
        parsedGood,
        keepWepArtiNotInImport,
        keepCharNotInImport,
        ignoreDups,
        keepEquipped
      )
      return copy
    }
  }, [
    database,
    parsedGood,
    importState,
    keepWepArtiNotInImport,
    keepCharNotInImport,
    ignoreDups,
    keepEquipped,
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
  const teamFile = !commitError && !!parseState.teamFile
  const isBusy = Boolean(committing)
  const isProcessing = Boolean(activeProgress)
  const { importResult, importedDatabase } = importState

  const displayLabel = source
    ? source.kind === 'file'
      ? `${source.name} (${formatBytes(source.size)})`
      : `${t('uploadCard.pastedData', 'Pasted JSON')} (${formatBytes(source.size)})`
    : ''

  const openLabel = t('uploadCard.buttons.open')
  const clearLabel = t('uploadCard.buttons.clear', 'Clear')
  const closeLabel = t('uploadCard.buttons.close', 'Close')

  return (
    <CardThemed
      onDragOver={(e) => {
        e.preventDefault()
        if (!isBusy) setIsDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setIsDragging(false)
      }}
      onDrop={onDrop}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minHeight: 34,
          px: 2,
          pt: 1.5,
        }}
      >
        <Typography
          component="h2"
          sx={{ flexGrow: 1, fontSize: 17, fontWeight: 650 }}
        >
          <Trans t={t} i18nKey="settings:uploadCard.title" />
        </Typography>
        {onClose && (
          <IconButton
            size="small"
            aria-label={closeLabel}
            disabled={isBusy}
            onClick={onClose}
          >
            <Close fontSize="small" />
          </IconButton>
        )}
      </Box>
      <Box
        sx={{
          px: 2,
          pt: 1.25,
          pb: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        {/* juanlab: import dalla vetrina di Enka o da Akasha; i pezzi non importati restano nel database */}
        <EnkaUidImport
          index={index}
          initialUid={initialUid}
          onClose={onReplace}
        />
        <GcwebSettingsBox />
        <InvisInput
          ref={fileInputRef}
          accept=".json"
          id={`icon-button-file-${index}`}
          type="file"
          disabled={isBusy}
          onChange={onUpload}
        />
        {source ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              minHeight: 44,
              pl: 1.5,
              pr: 0.75,
              borderRadius: 1,
              bgcolor: giTokens.panelDark,
              boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
            }}
          >
            <TextSnippetIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
            <Typography noWrap sx={{ flexGrow: 1, fontSize: 14 }}>
              {displayLabel}
            </Typography>
            {!isBusy && (
              <Tooltip title={clearLabel}>
                <IconButton
                  size="small"
                  aria-label={clearLabel}
                  onClick={clearInput}
                >
                  <Close fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        ) : (
          <>
            <Box
              component="label"
              htmlFor={`icon-button-file-${index}`}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                minHeight: 76,
                px: 2,
                borderRadius: 1,
                border: `1px dashed ${
                  isDragging ? giTokens.signal : giTokens.hairlineStrong
                }`,
                bgcolor: isDragging
                  ? alpha(giTokens.signal, 0.07)
                  : giTokens.panelDark,
                cursor: isBusy ? undefined : 'pointer',
                transition:
                  'border-color 120ms ease, background-color 120ms ease',
                '&:hover': { borderColor: alpha(giTokens.parchment, 0.34) },
              }}
            >
              <UploadFileIcon sx={{ color: 'text.secondary' }} />
              <Typography sx={{ flexGrow: 1, minWidth: 0, fontSize: 14 }}>
                <Trans t={t} i18nKey="settings:uploadCard.hint" />
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                disabled={isBusy}
                startIcon={<FileOpen />}
                onClick={(e) => {
                  e.preventDefault()
                  fileInputRef.current?.click()
                }}
              >
                {openLabel}
              </Button>
            </Box>
            <Box>
              <Typography
                component="label"
                htmlFor={pasteId}
                sx={{
                  display: 'block',
                  mb: 0.5,
                  fontSize: 13,
                  color: 'text.secondary',
                }}
              >
                <Trans t={t} i18nKey="settings:uploadCard.hintPaste" />
              </Typography>
              <Box
                component="textarea"
                id={pasteId}
                spellCheck={false}
                disabled={isBusy}
                sx={{
                  display: 'block',
                  width: '100%',
                  minHeight: 88,
                  p: 1.25,
                  fontFamily: 'monospace',
                  fontSize: 12.5,
                  color: 'text.primary',
                  bgcolor: giTokens.panelDark,
                  border: `1px solid ${giTokens.hairline}`,
                  borderRadius: 1,
                  resize: 'vertical',
                  '&:focus-visible': {
                    outline: `2px solid ${giTokens.gold}`,
                    outlineOffset: -1,
                  },
                }}
                value={pasteText}
                onPaste={onPaste}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </Box>
          </>
        )}
        {hasInput && (
          <Box
            sx={{
              display: 'flex',
              columnGap: 2,
              rowGap: 0.25,
              flexWrap: 'wrap',
              '& .MuiFormControlLabel-label': { fontSize: 13.5 },
              '& .MuiCheckbox-root': { py: 0.5 },
            }}
          >
            <ImportOption
              label={t('uploadCard.buttons.detectDups')}
              tooltip={
                ignoreDups
                  ? t('uploadCard.tooltip.ignoreDup')
                  : t('uploadCard.tooltip.detectdup')
              }
              checked={!ignoreDups}
              disabled={isBusy}
              onChange={(checked) => setIgnoreDups(!checked)}
            />
            <ImportOption
              label={t(
                'uploadCard.buttons.keepEquipped',
                'Keep what is equipped here'
              )}
              tooltip={
                keepEquipped
                  ? t(
                      'uploadCard.tooltip.keepEquipped',
                      'Your characters keep the gear they wear here. New gear comes unequipped, except on characters this file adds.'
                    )
                  : t(
                      'uploadCard.tooltip.equipAsInFile',
                      'Gear is equipped as in this file.'
                    )
              }
              checked={keepEquipped}
              disabled={isBusy}
              onChange={setKeepEquipped}
            />
            <ImportOption
              label={t('uploadCard.buttons.delWepArtiNotInImport')}
              tooltip={
                keepWepArtiNotInImport
                  ? t('uploadCard.tooltip.keepWepArtiNotInImport')
                  : t('uploadCard.tooltip.delWepArtiNotInImport')
              }
              checked={!keepWepArtiNotInImport}
              destructive
              disabled={isBusy}
              onChange={setDelWepArtiChoice}
            />
            <ImportOption
              label={t('uploadCard.buttons.delCharNotInImport')}
              tooltip={
                keepCharNotInImport
                  ? t('uploadCard.tooltip.keepCharNotInImport')
                  : t('uploadCard.tooltip.delCharNotInImport')
              }
              checked={!keepCharNotInImport}
              destructive
              disabled={isBusy}
              onChange={setDelCharChoice}
            />
          </Box>
        )}
        {activeProgress && (
          <Box>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 1,
                mb: 0.75,
              }}
            >
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                {activeProgress.label}
              </Typography>
              <Typography
                noWrap
                sx={{
                  fontSize: 12.5,
                  color: 'text.secondary',
                  fontVariantNumeric: 'tabular-nums',
                }}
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
              sx={{ height: 4, borderRadius: 2 }}
            />
          </Box>
        )}
        {errorMsg && !activeProgress && (
          <Alert
            severity={teamFile ? 'info' : 'error'}
            action={
              teamFile && (
                <Button
                  color="inherit"
                  size="small"
                  component={RouterLink}
                  to="/teams"
                  state={{ openImportModal: true, teamData: rawText }}
                >
                  {t('uploadCard.openTeamImport', 'Open in Import team')}
                </Button>
              )
            }
          >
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
            <RemovalNotes result={importResult} />
          </Box>
        )}
      </Box>
      <GOUploadAction
        index={index}
        latestImport={latestImport}
        removals={importResult && removed(importResult)}
        options={{
          ...(ignoreDups && { ignoreDups }),
          ...(delWepArtiChoice === false && { keepGear: true }),
          ...((delCharChoice ?? remembered.deleteChars) && {
            deleteChars: true,
          }),
          ...(keepEquipped && { keepEquipped }),
        }}
        committing={Boolean(committing)}
        disabled={isProcessing || !importState.ready || !latestImport}
        onCommitProgress={setCommitting}
        onCommitError={setCommitError}
        reset={reset}
      />
    </CardThemed>
  )
}

function ImportOption({
  label,
  tooltip,
  checked,
  destructive = false,
  disabled,
  onChange,
}: {
  label: ReactNode
  tooltip: ReactNode
  checked: boolean
  destructive?: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <Tooltip
      describeChild
      title={tooltip}
      placement="top"
      enterDelay={400}
      arrow
    >
      <FormControlLabel
        label={label}
        disabled={disabled}
        control={
          <Checkbox
            size="small"
            checked={checked}
            color={destructive ? 'error' : 'primary'}
            onChange={(_, checked) => onChange(checked)}
          />
        }
      />
    </Tooltip>
  )
}

/** Before the update: a file that looks partial, and kinds it has none of (always kept) */
function RemovalNotes({ result }: { result: ImportResult }) {
  const { t } = useTranslation('settings')
  const missing = notInFile(result)
  const partial = partialKinds(result, missing)
  const emptyKinds = removalKinds.filter(
    (kind) =>
      !result[kind].import &&
      result[kind].beforeMerge > 0 &&
      (kind !== 'characters' || !result.keepCharNotInImport)
  )
  if (!partial.length && !emptyKinds.length) return null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1 }}>
      {!!partial.length && (
        <Alert severity="warning">
          <AlertTitle>
            {t(
              'uploadCard.partial.title',
              'This file looks like only part of your inventory'
            )}
          </AlertTitle>
          {partial.map((kind) => (
            <Typography key={kind} variant="body2">
              {kind === 'weapons'
                ? t(
                    'uploadCard.partial.weapons',
                    'Weapons not in this file: {{missing, number}} of your {{total, number}} (the file has {{inFile, number}}).',
                    {
                      missing: missing[kind],
                      total: result[kind].beforeMerge,
                      inFile: result[kind].import,
                    }
                  )
                : t(
                    'uploadCard.partial.artifacts',
                    'Artifacts not in this file: {{missing, number}} of your {{total, number}} (the file has {{inFile, number}}).',
                    {
                      missing: missing[kind],
                      total: result[kind].beforeMerge,
                      inFile: result[kind].import,
                    }
                  )}
            </Typography>
          ))}
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            {result.keepWepArtiNotInImport
              ? t(
                  'uploadCard.partial.kept',
                  'They are kept. Turn on “{{option}}” only if this file is your whole inventory.',
                  { option: t('uploadCard.buttons.delWepArtiNotInImport') }
                )
              : t('uploadCard.partial.removed', 'Updating will remove them.')}
          </Typography>
        </Alert>
      )}
      {emptyKinds.map((kind) => (
        <Alert key={kind} severity="info">
          {kind === 'weapons'
            ? t(
                'uploadCard.emptyKept.weapons',
                'This file has no weapons, so your weapons ({{count, number}}) are kept.',
                { count: result[kind].beforeMerge }
              )
            : kind === 'artifacts'
              ? t(
                  'uploadCard.emptyKept.artifacts',
                  'This file has no artifacts, so your artifacts ({{count, number}}) are kept.',
                  { count: result[kind].beforeMerge }
                )
              : t(
                  'uploadCard.emptyKept.characters',
                  'This file has no characters, so your characters ({{count, number}}) are kept.',
                  { count: result[kind].beforeMerge }
                )}
        </Alert>
      ))}
    </Box>
  )
}

function GOUploadAction({
  index,
  latestImport,
  removals,
  options,
  committing,
  disabled,
  onCommitProgress,
  onCommitError,
  reset,
}: {
  index: number
  latestImport?: () => ArtCharDatabase
  removals?: Removals
  /** Remembered with the database for its next upload */
  options: DBImportOptions
  committing: boolean
  disabled: boolean
  onCommitProgress: (progress: WorkProgress | null) => void
  onCommitError: (error: string) => void
  reset: () => void
}) {
  const { databases, setDatabase } = useContext(DatabaseContext)
  const database = databases[index]
  const { t, i18n } = useTranslation('settings')
  const removedItems = removalKinds
    .filter((kind) => removals?.[kind])
    .map((kind) =>
      kind === 'weapons'
        ? t('uploadCard.removeCount.weapons', {
            count: removals!.weapons,
            defaultValue_one: '{{count, number}} weapon',
            defaultValue_other: '{{count, number}} weapons',
          })
        : kind === 'artifacts'
          ? t('uploadCard.removeCount.artifacts', {
              count: removals!.artifacts,
              defaultValue_one: '{{count, number}} artifact',
              defaultValue_other: '{{count, number}} artifacts',
            })
          : t('uploadCard.removeCount.characters', {
              count: removals!.characters,
              defaultValue_one: '{{count, number}} character',
              defaultValue_other: '{{count, number}} characters',
            })
    )
  const latestDbRef = useRef(database)
  latestDbRef.current = database
  const optionsRef = useRef(options)
  optionsRef.current = options
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const replaceDB = useCallback(async () => {
    if (!latestImport || committing) return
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
    let importedDatabase: ArtCharDatabase
    try {
      importedDatabase = latestImport()
      importedDatabase.dbMeta.set({ importOptions: optionsRef.current })
      importedDatabase.takeStorageFrom(database)
      setDatabase(index, importedDatabase)
      countUse('import-file')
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
    latestImport,
    index,
    onCommitError,
    onCommitProgress,
    reset,
    setDatabase,
    t,
  ])

  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'flex-end',
        px: 2,
        py: 1.25,
        borderTop: `1px solid ${giTokens.hairline}`,
      }}
    >
      <Button
        color={removedItems.length ? 'error' : undefined}
        disabled={disabled || committing}
        onClick={() => void replaceDB()}
        startIcon={
          committing ? (
            <CircularProgress size={16} color="inherit" />
          ) : (
            <UploadFileIcon />
          )
        }
        sx={removedItems.length || disabled || committing ? undefined : giCtaSx}
      >
        {removedItems.length ? (
          t('uploadCard.replaceAndRemove', 'Update and remove {{items}}', {
            items: new Intl.ListFormat(htmlLang(i18n.language), {
              type: 'conjunction',
            }).format(removedItems),
          })
        ) : (
          <Trans t={t} i18nKey="settings:uploadCard.replaceDatabase" />
        )}
      </Button>
    </Box>
  )
}
