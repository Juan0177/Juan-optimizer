import {
  DBCachedStorage,
  followRemoteSaves,
  getAppStorage,
  getAppStorageKind,
} from '@genshin-optimizer/common/database'
import { CardHeaderCustom, CardThemed } from '@genshin-optimizer/common/ui'
import { objMap } from '@genshin-optimizer/common/util'
import { SdStorage } from '@mui/icons-material'
import { Alert, alpha, Box, Divider, Typography } from '@mui/material'
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** UTF-8 byte length matching `new Blob([str]).size` without allocating Blobs per key. */
function utf8ByteLength(str: string): number {
  let bytes = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        i++
      } else bytes += 3
    } else bytes += 3
  }
  return bytes
}

function computeStorageUsage(indexedDb: boolean) {
  const entries: [string, string][] = indexedDb
    ? getAppStorage().entries
    : Object.keys(localStorage).map((key) => [
        key,
        localStorage.getItem(key) ?? '',
      ])
  let totalBytes = 0
  const bytesByCategory = {
    activeGo: 0,
    goDb1: 0,
    goDb2: 0,
    goDb3: 0,
    goDb4: 0,
  }
  for (const [key, value] of entries) {
    const size = utf8ByteLength(key) + (value ? utf8ByteLength(value) : 0)
    totalBytes += size
    if (key.startsWith('extraDatabase')) {
      switch (key[key.length - 1]) {
        case '1':
          bytesByCategory.goDb1 += size
          continue
        case '2':
          bytesByCategory.goDb2 += size
          continue
        case '3':
          bytesByCategory.goDb3 += size
          continue
        case '4':
          bytesByCategory.goDb4 += size
          continue
      }
    } else {
      bytesByCategory.activeGo += size
    }
  }
  return { totalBytes, bytesByCategory }
}

const MAX_LOCAL_STORAGE_MB = 5
/** Told apart by every kind of eyes, next to each other on the panel */
const COLORS: Record<string, string> = {
  activeGo: '#338ced',
  goDb1: '#e76624',
  goDb2: '#00a888',
  goDb3: '#d28e05',
  goDb4: '#e24d8b',
}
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
  const memoizedUsage = useMemo(() => {
    void revision
    return isCachedStorage ? computeStorageUsage(indexedDb) : undefined
  }, [indexedDb, isCachedStorage, revision])
  const { totalBytes, bytesByCategory } =
    memoizedUsage ?? computeStorageUsage(indexedDb)
  const MBByCategory = objMap(bytesByCategory, (v) => v / 1024 / 1024)
  const totalMB = totalBytes / 1024 / 1024
  const percent = limitMB ? (totalMB / limitMB) * 100 : 0
  const color =
    percent > ERROR_PERCENT_THRESH
      ? 'error.main'
      : percent > WARNING_PERCENT_THRESH
        ? 'warning.main'
        : 'text.primary'
  // (of localStorage's 5 MB, a limit that is met; else of what is used)
  const whole = indexedDb ? totalMB : Math.max(limitMB, totalMB)
  const parts = Object.entries(MBByCategory).map(([key, megabytes]) => ({
    key,
    name: t(`storage.${key}`),
    megabytes,
    share: whole ? megabytes / whole : 0,
  }))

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
            {parts.map(({ key, name, megabytes, share }) => (
              <Box
                component="tr"
                key={key}
                // juanlab: WCAG AA, le righe quasi vuote restano leggibili (non text.disabled)
                sx={{
                  color: megabytes >= 0.005 ? undefined : 'text.secondary',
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
                    style={{ background: COLORS[key] }}
                  />
                  {name}
                </th>
                <td>{megabytesText(megabytes, 2)}</td>
                <Box component="td" sx={{ color: 'text.secondary' }}>
                  {megabytes >= 0.005 && percentText(share)}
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
  parts: { key: string; name: string; megabytes: number; share: number }[]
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
      {shown.map(({ key, name, megabytes, share }) => {
        const start = from
        from += share * around
        return (
          <circle
            key={key}
            cx={RING.size / 2}
            cy={RING.size / 2}
            r={radius}
            stroke={COLORS[key]}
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
