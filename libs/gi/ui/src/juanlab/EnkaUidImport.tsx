// juanlab: campo UID nella scheda di import. Legge la vetrina da Enka.network oppure tutte le build salvate su
// Akasha (tramite il Worker di JuanLab), le converte in GOOD e mostra l'anteprima di Stellar (EnkaImportDialog):
// scegli i personaggi (Nuovo / Aggiorna / Aggiornato), con o senza armi e manufatti, poi importa nel database.
// La fonte scelta resta salvata nel browser.
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { CardThemed } from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ImportResult } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { DatabaseContext } from '@genshin-optimizer/gi/db-ui'
import type {
  EnkaImport,
  EnkaShowcase,
  IGOOD,
} from '@genshin-optimizer/gi/good'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { CloudDownload } from '@mui/icons-material'
import {
  Alert,
  Box,
  Button,
  CardContent,
  CircularProgress,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Done, Preview } from '../components/database/EnkaImportDialog'
import { AkashaError, akashaToGood, fetchAkasha } from './akashaToGood'
import type { EnkaSkipped } from './enkaToGood'
import {
  EnkaError,
  enkaToGood,
  fetchAvatarStore,
  fetchEnka,
} from './enkaToGood'

export const isUid = (uid: string) => /^\d{9,10}$/.test(uid)

export type ImportSource = 'enka' | 'akasha'
const SOURCE_KEY = 'juanlab-import-source'
export function getImportSource(): ImportSource {
  try {
    return localStorage.getItem(SOURCE_KEY) === 'akasha' ? 'akasha' : 'enka'
  } catch {
    return 'enka'
  }
}
export function saveImportSource(source: ImportSource) {
  try {
    localStorage.setItem(SOURCE_KEY, source)
  } catch {
    // senza localStorage resta Enka
  }
}

/** Scelta tra Enka (vetrina attuale) e Akasha (tutte le build salvate). */
export function ImportSourceToggle({
  value,
  onChange,
}: {
  value: ImportSource
  onChange: (source: ImportSource) => void
}) {
  const { t } = useTranslation('juanlab')
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      onChange={(_e, next: ImportSource | null) => {
        if (!next) return
        saveImportSource(next)
        onChange(next)
      }}
      aria-label={t('import.sourceLabel')}
      sx={{ flexWrap: 'wrap' }}
    >
      <ToggleButton value="enka" sx={{ textTransform: 'none' }}>
        {t('import.sourceEnka')}
      </ToggleButton>
      <ToggleButton value="akasha" sx={{ textTransform: 'none' }}>
        {t('import.sourceAkasha')}
      </ToggleButton>
    </ToggleButtonGroup>
  )
}

const ext = (href: string) => (
  // biome-ignore lint/a11y/useAnchorContent: il testo del link arriva dalla traduzione
  <a href={href} target="_blank" rel="noreferrer" />
)

/** What a UID brought in, before it is imported: the preview's data, as Stellar's Enka import has it */
type Loaded = {
  source: ImportSource
  showcase: EnkaShowcase
  data: EnkaImport
  /** Akasha: how many builds each character has */
  builds?: Partial<Record<CharacterKey, number>>
}

const SKIP_ITEM = {
  char: 'character',
  weapon: 'weapon',
  artifact: 'artifact',
} as const

/**
 * The GOOD of the selected characters. With their gear: what they wear and, from Akasha, the weapons
 * and artifacts of their saved builds (which stay unequipped), with the builds themselves.
 */
export function selectedGood(
  good: IGOOD & { builds?: unknown[] },
  selected: Set<CharacterKey>,
  withGear: boolean
) {
  const locations = new Set<string>(
    [...selected].map((k) => charKeyToLocCharKey(k))
  )
  const builds = (
    (good.builds ?? []) as {
      characterKey: CharacterKey
      weaponId?: string
      artifactIds?: Record<string, string | undefined>
    }[]
  ).filter((b) => selected.has(b.characterKey))
  const inBuilds = new Set<string>(
    builds.flatMap((b) => [
      ...(b.weaponId ? [b.weaponId] : []),
      ...Object.values(b.artifactIds ?? {}).filter((id): id is string => !!id),
    ])
  )
  const mine = <T extends { location?: string; id?: string }>(list?: T[]) =>
    withGear
      ? list?.filter(
          (x) =>
            (x.location && locations.has(x.location)) ||
            (x.id && inBuilds.has(x.id))
        )
      : undefined
  return {
    ...good,
    characters: good.characters?.filter((c) => selected.has(c.key)),
    weapons: mine(good.weapons as { location?: string; id?: string }[]),
    artifacts: mine(good.artifacts as { location?: string; id?: string }[]),
    ...(good.builds ? { builds: withGear ? builds : [] } : {}),
  }
}

export function EnkaUidImport({
  index,
  onClose,
  initialUid = '',
}: {
  /** The database slot it imports into */
  index: number
  /** After the import: closes the import window */
  onClose?: () => void
  initialUid?: string
}) {
  const { t } = useTranslation('juanlab')
  const { t: tUi } = useTranslation('ui')
  const { databases, setDatabase } = useContext(DatabaseContext)
  const database = databases[index]
  const [uid, setUid] = useState(initialUid)
  const [source, setSource] = useState<ImportSource>(getImportSource)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [msg, setMsg] = useState<{
    kind: 'success' | 'error' | 'warning'
    text: string
  }>()
  const [loaded, setLoaded] = useState<Loaded>()
  const [selected, setSelected] = useState<Set<CharacterKey>>(new Set())
  const [withGear, setWithGear] = useState(true)
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<ImportResult>()

  const skippedText = useCallback(
    (skipped: EnkaSkipped[]) => {
      const SKIP = {
        char: 'import.skippedChar',
        weapon: 'import.skippedWeapon',
        artifact: 'import.skippedArtifact',
      } as const
      const list = [
        ...new Set(skipped.map((s) => t(SKIP[s.kind], { id: s.id }))),
      ]
      return list.length ? t('import.skipped', { list: list.join(', ') }) : ''
    },
    [t]
  )

  const show = useCallback(
    (
      from: ImportSource,
      clean: string,
      good: IGOOD,
      imported: CharacterKey[],
      skipped: EnkaSkipped[],
      nickname: string,
      builds?: Partial<Record<CharacterKey, number>>
    ) => {
      const characters = imported.filter((k, i) => imported.indexOf(k) === i)
      setSelected(new Set(characters))
      setLoaded({
        source: from,
        showcase: { uid: clean, playerInfo: { nickname } },
        data: {
          good,
          characters,
          // (the preview counts the characters left out; the warning below names them all)
          skipped: skipped.map((s) => ({
            avatarId: s.id,
            item: SKIP_ITEM[s.kind],
          })),
        },
        builds,
      })
      const text = skippedText(skipped)
      setMsg(text ? { kind: 'warning', text } : undefined)
    },
    [skippedText]
  )

  const load = useCallback(
    async (value: string, from: ImportSource) => {
      const clean = value.replace(/\D/g, '')
      if (!isUid(clean)) {
        setMsg({ kind: 'error', text: t('import.uidInvalid') })
        return
      }
      setLoading(true)
      setMsg(undefined)
      setProgress('')
      setLoaded(undefined)
      setResult(undefined)
      try {
        if (from === 'akasha') {
          const [data, store] = await Promise.all([
            fetchAkasha(clean, (done, total) =>
              setProgress(t('import.akashaProgress', { done, total }))
            ),
            fetchAvatarStore(),
          ])
          if (!data.builds.length) {
            setMsg({ kind: 'error', text: t('import.akashaEmpty') })
            return
          }
          const res = akashaToGood(data, store)
          const builds: Partial<Record<CharacterKey, number>> = {}
          for (const b of res.good.builds as { characterKey: CharacterKey }[])
            builds[b.characterKey] = (builds[b.characterKey] ?? 0) + 1
          show(
            'akasha',
            clean,
            res.good as unknown as IGOOD,
            res.imported,
            res.skipped,
            t('import.akashaNick', {
              defaultValue: 'Akasha · {{count}} build',
              count: res.builds,
            }),
            builds
          )
          return
        }
        const [data, store] = await Promise.all([
          fetchEnka(clean),
          fetchAvatarStore(),
        ])
        if (!data.avatarInfoList?.length) {
          setMsg({ kind: 'error', text: t('import.empty') })
          return
        }
        const res = enkaToGood(data, store)
        if (!res.imported.length) {
          setMsg({
            kind: 'error',
            text: skippedText(res.skipped) || t('import.empty'),
          })
          return
        }
        show(
          'enka',
          clean,
          res.good as unknown as IGOOD,
          res.imported,
          res.skipped,
          res.nickname
        )
      } catch (e) {
        setMsg({
          kind: 'error',
          text:
            e instanceof AkashaError
              ? t(
                  [
                    `import.akashaErrors.${e.status}`,
                    'import.akashaErrors.other',
                  ],
                  { status: e.status }
                )
              : e instanceof EnkaError
                ? t([`import.errors.${e.status}`, 'import.errors.other'], {
                    status: e.status,
                  })
                : t(
                    from === 'akasha'
                      ? 'import.akashaNetwork'
                      : 'import.network'
                  ),
        })
      } finally {
        setLoading(false)
        setProgress('')
      }
    },
    [t, show, skippedText]
  )

  const runImport = () => {
    if (!loaded || !database) return
    setImporting(true)
    // (a moment to show it is working: the import is one synchronous step)
    setTimeout(() => {
      try {
        const good = selectedGood(loaded.data.good, selected, withGear)
        const storage = new SandboxStorage()
        storage.copyFrom(database.storage)
        const imported = new ArtCharDatabase(database.dbIndex, storage)
        // merged: what is not in the import stays, and pieces already there are matched
        const res = imported.importGOOD(
          good as Parameters<ArtCharDatabase['importGOOD']>[0],
          true,
          true,
          false
        )
        imported.swapStorage(database)
        setDatabase(index, imported)
        imported.toExtraLocalDB()
        setResult(res)
        setLoaded(undefined)
      } catch {
        setMsg({ kind: 'error', text: t('import.failed', 'Import failed.') })
      } finally {
        setImporting(false)
      }
    }, 30)
  }

  // dalla home: l'UID arriva gia scritto e si carica subito, con la fonte scelta li
  const started = useRef(false)
  useEffect(() => {
    if (initialUid && !started.current) {
      started.current = true
      load(initialUid, getImportSource())
    }
  }, [initialUid, load])

  const builds = loaded?.builds
  const buildCount = builds
    ? [...selected].reduce((n, k) => n + (builds[k] ?? 0), 0)
    : 0

  return (
    <CardThemed sx={{ mb: 2 }}>
      <CardContent sx={{ display: 'grid', gap: 1.5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
          {t('import.title')}
        </Typography>
        {result ? (
          <>
            <Done result={result} />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button
                variant="text"
                color="inherit"
                onClick={() => setResult(undefined)}
              >
                {t('import.again', 'Import another UID')}
              </Button>
              {onClose && (
                <Button sx={giCtaSx} onClick={onClose}>
                  {tUi('enka.close', 'Close')}
                </Button>
              )}
            </Box>
          </>
        ) : loaded ? (
          <>
            <Preview
              showcase={loaded.showcase}
              data={loaded.data}
              selected={selected}
              setSelected={setSelected}
              withGear={withGear}
              setWithGear={setWithGear}
              onChangeUid={() => {
                setLoaded(undefined)
                setMsg(undefined)
              }}
              disabled={importing}
            />
            {loaded.source === 'akasha' && (
              <Typography variant="body2" color="text.secondary">
                {withGear
                  ? t('import.akashaBuilds', {
                      defaultValue:
                        'With {{count}} saved builds: each becomes a build in the character’s build menu; the most recent one stays equipped.',
                      count: buildCount,
                    })
                  : t(
                      'import.akashaNoBuilds',
                      'Without weapons and artifacts, the saved builds are not imported.'
                    )}
              </Typography>
            )}
            {msg && <Alert severity={msg.kind}>{msg.text}</Alert>}
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button
                variant="text"
                color="inherit"
                disabled={importing}
                onClick={() => {
                  setLoaded(undefined)
                  setMsg(undefined)
                }}
              >
                {tUi('enka.cancel', 'Cancel')}
              </Button>
              <Button
                sx={giCtaSx}
                disabled={!selected.size || importing}
                onClick={runImport}
                startIcon={
                  importing ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : undefined
                }
              >
                {selected.size === 1
                  ? tUi('enka.importOne', 'Import 1 character')
                  : tUi('enka.import', {
                      defaultValue: 'Import {{count}} characters',
                      count: selected.size,
                    })}
              </Button>
            </Box>
          </>
        ) : (
          <>
            <Box>
              <ImportSourceToggle value={source} onChange={setSource} />
            </Box>
            <Box
              component="form"
              onSubmit={(e) => {
                e.preventDefault()
                load(uid, source)
              }}
              sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}
            >
              <TextField
                size="small"
                label={t('import.uidLabel')}
                value={uid}
                onChange={(e) => setUid(e.target.value)}
                inputProps={{ inputMode: 'numeric', maxLength: 10 }}
                sx={{ flex: '1 1 12em' }}
              />
              <Button
                type="submit"
                color="info"
                disabled={loading || !isUid(uid.replace(/\D/g, ''))}
                startIcon={
                  loading ? <CircularProgress size="1em" /> : <CloudDownload />
                }
              >
                {t('import.load')}
              </Button>
            </Box>
            <Typography
              variant="caption"
              sx={{ display: 'block', color: 'text.secondary' }}
            >
              <Trans
                t={t}
                i18nKey={
                  source === 'akasha' ? 'import.hintAkasha' : 'import.hint'
                }
                components={{
                  enka: ext('https://enka.network/'),
                  akasha: ext('https://akasha.cv/'),
                }}
              />
            </Typography>
            {progress && <Typography variant="body2">{progress}</Typography>}
            {msg && <Alert severity={msg.kind}>{msg.text}</Alert>}
          </>
        )}
      </CardContent>
    </CardThemed>
  )
}
