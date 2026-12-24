import { DAY_MS, HOUR_MS, SECOND_MS } from '@genshin-optimizer/common/util'
import { RESIN_RECH_MS } from '@genshin-optimizer/gi/consts'
import { RESIN_MAX } from '@genshin-optimizer/gi/db'

/** The hour of the server's clock at which its day begins */
const RESET_HOUR = 4

/** The server's clock (read it as if in UTC), and the time until its daily reset */
export function serverClock(now: number, offset: number) {
  const time = now + offset
  const sinceReset = (time - RESET_HOUR * HOUR_MS) % DAY_MS
  return { time: new Date(time), untilReset: DAY_MS - sinceReset }
}

type StoredResin = { resin: number; resinDate: number }

/** The resin by now, from what it was when it was set */
export function resinAt({ resin, resinDate }: StoredResin, now: number) {
  const fullAt = resinDate + Math.max(0, RESIN_MAX - resin) * RESIN_RECH_MS
  if (now >= fullAt)
    return { resin: Math.max(resin, RESIN_MAX), full: true, fullAt } as const
  const gained = Math.max(0, Math.floor((now - resinDate) / RESIN_RECH_MS))
  const lastAt = resinDate + gained * RESIN_RECH_MS
  return {
    resin: resin + gained,
    full: false,
    fullAt,
    lastAt,
    nextAt: lastAt + RESIN_RECH_MS,
  } as const
}

/** The resin set by hand: some spent or gained keeps the time run towards the next one */
export function withResin(
  stored: StoredResin,
  resin: number,
  now: number,
  { spent = false } = {}
): StoredResin {
  const was = resinAt(stored, now)
  if (was.full)
    return { resin, resinDate: resin >= RESIN_MAX ? was.fullAt : now }
  return { resin, resinDate: spent && resin < RESIN_MAX ? was.lastAt : now }
}

/** "3:20:11", "4:05" */
export function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / SECOND_MS))
  const two = (n: number) => `${n}`.padStart(2, '0')
  const [h, m, s] = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
