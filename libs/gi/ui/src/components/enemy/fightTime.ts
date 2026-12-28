import type { TFunction } from 'i18next'

/** A fight's length: 4:33 (an hour or more: 1:02:05) */
export function formatFightTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '–'
  const total = Math.round(seconds)
  const pad = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/**
 * A fight's length in words, not to be misread: 43s, 1m 43s, 10m, 1h 02m (`formatFightTime`'s
 * 0:43 is for a time axis)
 */
export function formatDuration(t: TFunction, seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '–'
  const total = Math.round(seconds)
  const pad = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h)
    return t('page_team:enemyEditor.duration.hm', {
      defaultValue: '{{h}}h {{m}}m',
      h,
      m: pad(m),
    })
  if (m)
    return s
      ? t('page_team:enemyEditor.duration.ms', {
          defaultValue: '{{m}}m {{s}}s',
          m,
          s: pad(s),
        })
      : t('page_team:enemyEditor.duration.m', { defaultValue: '{{m}}m', m })
  return t('page_team:enemyEditor.duration.s', { defaultValue: '{{s}}s', s })
}
