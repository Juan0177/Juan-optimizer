import {
  DB_SLOTS,
  DBCachedStorage,
  followRemoteSaves,
  getAppStorage,
  getAppStorageKind,
  slotOfCopy,
} from '@genshin-optimizer/common/database'
import { CardHeaderCustom, CardThemed } from '@genshin-optimizer/common/ui'
import { SdStorage } from '@mui/icons-material'
import { Alert, alpha, Box, Divider, Typography } from '@mui/material'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Entries with their size: one that has not changed is not counted again (they can be 70 MB) */
type Sizes = Map<string, { value: string; bytes: number }>

/** The bytes of the database in use (with all that is no copy), then those of each saved copy, by slot */
function computeStorageUsage(indexedDb: boolean, sizes: Sizes) {
  const entries: [string, string][] = indexedDb
    ? getAppStorage().entries
    : Object.keys(localStorage).map((key) => [
        key,
        localStorage.getItem(key) ?? '',
      ])
  const encoder = new TextEncoder()
  const bytes = [0, ...DB_SLOTS.map(() => 0)]
  for (const [key, value] of entries) {
    const known = sizes.get(key)
    const size =
      known?.value === value ? known.bytes : encoder.encode(key + value).length
    sizes.set(key, { value, bytes: size })
    bytes[slotOfCopy(key) ?? 0] += size
  }
  return bytes
}

const MAX_LOCAL_STORAGE_MB = 5
/** Told apart by every kind of eyes, next to each other on the panel (as in `computeStorageUsage`) */
const COLORS = [
  '#338ced',
  '#e76624',
  '#00a888',
  '#d28e05',
  '#e24d8b',
  '#d7c3f4',
  '#91e962',
  '#7b6549',
  '#8e479d',
  '#72cec1',
  '#be260b',
]
/** These have their line with nothing in them, too */
const ALWAYS_LISTED = 4
/** Less than that reads as nothing */
const NOTHING_MB = 0.005
const WARNING_PERCENT_THRESH = 75
const ERROR_PERCENT_THRESH = 90
/** What the data take: in IndexedDB (of what the browser allows this site), or in localStorage (of 5 MB) */
export function LocalStorageUsageCard() {
  const { t } = useTranslation('common')
  const titleId = useId()
  const indexedDb = getAppStorageKind() === 'indexeddb'
  // (IndexedDB: the browser's allowance for the site, a share of the disk)
  const [quotaMB, setQuotaMB] = useState<number>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!indexedDb) return
    navigator.storage
      ?.estimate?.()
      .then(({ quota }) => quota && setQuotaMB(quota / 1024 / 1024))
      .catch(() => undefined)
  }, [indexedDb])
  const storage = getAppStorage()
  const isCachedStorage = storage instanceof DBCachedStorage
  useEffect(() => {
    if (!(storage instanceof DBCachedStorage)) return
    const bump = () => setRevision((r) => r + 1)
    const stopLocal = storage.follow(bump)
    const stopRemote = followRemoteSaves(bump)
    return () => {
      stopLocal()
      stopRemote()
    }
  }, [storage])
  const limitMB = indexedDb ? (quotaMB ?? 0) : MAX_LOCAL_STORAGE_MB
  const sizes = useRef<Sizes>(new Map())
  const memoizedUsage = useMemo(() => {
    void revision
    return isCachedStorage
      ? computeStorageUsage(indexedDb, sizes.current)
      : undefined
  }, [indexedDb, isCachedStorage, revision])
  const usage = memoizedUsage ?? computeStorageUsage(indexedDb, sizes.current)
  const totalMB = usage.reduce((sum, bytes) => sum + bytes) / 1024 / 1024
  const percent = limitMB ? (totalMB / limitMB) * 100 : 0
  const color =
    percent > ERROR_PERCENT_THRESH
      ? 'error.main'
      : percent > WARNING_PERCENT_THRESH
        ? 'warning.main'
        : 'text.primary'
  // (of localStorage's 5 MB, a limit that is met; else of what is used)
  const whole = indexedDb ? totalMB : Math.max(limitMB, totalMB)
  const parts = usage
    .map((bytes, slot) => ({
      slot,
      name: slot ? t('storage.goDb', { n: slot }) : t('storage.activeGo'),
      megabytes: bytes / 1024 / 1024,
      share: whole ? bytes / 1024 / 1024 / whole : 0,
    }))
    .filter(
      ({ slot, megabytes }) => slot <= ALWAYS_LISTED || megabytes >= NOTHING_MB
    )

  return (
    <CardThemed bgt="light" component="section" aria-labelledby={titleId}>
      <CardHeaderCustom
        avatar={<SdStorage sx={{ fontSize: 20, color: 'text.secondary' }} />}
        title={
          <Box component="h2" id={titleId} sx={{ m: 0, font: 'inherit' }}>
            {t('storage.title')}
          </Box>
        }
      />
      <Divider />
      <Box
        sx={{
          p: 2,
          display: 'grid',
          alignItems: 'center',
          columnGap: 4,
          rowGap: 2,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: 'repeat(2, minmax(0, 1fr))',
          },
        }}
      >
        {percent > WARNING_PERCENT_THRESH && (
          <Alert
            sx={{ gridColumn: '1 / -1' }}
            severity={percent > ERROR_PERCENT_THRESH ? 'error' : 'warning'}
          >
            {t('storage.warning')}
          </Alert>
        )}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2.5,
          }}
        >
          <Ring parts={parts} label={t('storage.title')} />
          <Box sx={{ minWidth: 0, maxWidth: 440 }}>
            <Typography
              sx={{
                fontSize: 22,
                fontWeight: 650,
                lineHeight: 1.3,
                fontVariantNumeric: 'tabular-nums',
                color,
              }}
            >
              {megabytesText(totalMB)}
              {!!limitMB && (
                <Box
                  component="span"
                  sx={{
                    fontSize: 15,
                    fontWeight: 500,
                    color: 'text.secondary',
                  }}
                >
                  {` / ${megabytesText(limitMB, 0)}`}
                </Box>
              )}
            </Typography>
            <Typography
              sx={{
                mt: 0.5,
                fontSize: 13,
                color: 'text.secondary',
                whiteSpace: 'pre-line',
              }}
            >
              {indexedDb
                ? t('storage.infoIndexedDb', "Saved in this browser's database")
                : t('storage.info')}
            </Typography>
          </Box>
        </Box>
        <Box
          component="table"
          sx={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 14,
            fontVariantNumeric: 'tabular-nums',
            '& th, & td': { p: 0, height: 30, textAlign: 'right' },
            '& th:first-of-type': { textAlign: 'left' },
            '& thead th': {
              fontSize: 13,
              fontWeight: 500,
              color: 'text.secondary',
            },
            '& tbody tr': { borderTop: 1, borderColor: 'divider' },
            '& tbody th': { fontWeight: 500 },
          }}
        >
          <thead>
            <tr>
              <th>{t('storage.category')}</th>
              <th>{t('storage.size')}</th>
              <Box component="th" sx={{ width: 64 }} />
            </tr>
          </thead>
          <tbody>
            {parts.map(({ slot, name, megabytes, share }) => (
              <Box
                component="tr"
                key={slot}
                // juanlab: WCAG AA, le righe quasi vuote restano leggibili (non text.disabled)
                sx={{
                  color: megabytes >= NOTHING_MB ? undefined : 'text.secondary',
                }}
              >
                <th scope="row">
                  <Box
                    component="span"
                    aria-hidden
                    sx={{
                      display: 'inline-block',
                      width: 12,
                      height: 12,
                      mr: 1.25,
                      borderRadius: '3px',
                      verticalAlign: '-1px',
                    }}
                    style={{ background: COLORS[slot] }}
                  />
                  {name}
                </th>
                <td>{megabytesText(megabytes, 2)}</td>
                <Box component="td" sx={{ color: 'text.secondary' }}>
                  {megabytes >= NOTHING_MB && percentText(share)}
                </Box>
              </Box>
            ))}
          </tbody>
        </Box>
      </Box>
    </CardThemed>
  )
}

const RING = { size: 112, width: 12 }
/** Each part's share of the whole, from the top on */
function Ring({
  parts,
  label,
}: {
  parts: { slot: number; name: string; megabytes: number; share: number }[]
  label: string
}) {
  const radius = (RING.size - RING.width) / 2
  const around = 2 * Math.PI * radius
  const shown = parts.filter(({ share }) => share >= 0.005)
  // (a little of the panel between two)
  const gap = shown.length > 1 ? 2 : 0
  let from = 0
  return (
    <Box
      component="svg"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${RING.size} ${RING.size}`}
      sx={{
        flexShrink: 0,
        width: RING.size,
        height: RING.size,
        transform: 'rotate(-90deg)',
        '& circle': { fill: 'none', strokeWidth: RING.width },
      }}
    >
      <Box
        component="circle"
        cx={RING.size / 2}
        cy={RING.size / 2}
        r={radius}
        sx={(theme) => ({ stroke: alpha(theme.palette.text.primary, 0.08) })}
      />
      {shown.map(({ slot, name, megabytes, share }) => {
        const start = from
        from += share * around
        return (
          <circle
            key={slot}
            cx={RING.size / 2}
            cy={RING.size / 2}
            r={radius}
            stroke={COLORS[slot]}
            strokeDasharray={`${Math.max(1, share * around - gap)} ${around}`}
            strokeDashoffset={-start}
          >
            <title>{`${name}: ${megabytesText(megabytes, 2)}`}</title>
          </circle>
        )
      })}
    </Box>
  )
}

const percentText = (share: number) =>
  `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`
const megabytesText = (megabytes: number, digits = 1) =>
  megabytes >= 1024
    ? `${(megabytes / 1024).toFixed(digits)} GB`
    : `${megabytes.toFixed(digits)} MB`
