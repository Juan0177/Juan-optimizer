import {
  CLOUD_FIRST,
  CLOUD_INTERVAL,
  CLOUD_RETRY,
  CLOUD_TRAVEL,
} from './kits/YumemizukiMizuki'
import type { SimulationResult } from './simulationTypes'

/*
 * Mizuki out of her clouds' range: a time here ("OUT0.8"), in gcsim how many times her next cloud
 * is tried again, each CLOUD_RETRY frames later (`walk[skip_ticks=2]`).
 */
const KEY = 'YumemizukiMizuki'
const CLOUD = 'Dreamdrifter Continuous Attack'
/** Her Skill, Burst and dash until she can wait, frames */
const SKILL_LEAD = 30
const BURST_LEAD = 91
const DASH_LEAD = 20

/** How often her next cloud is tried again in a played "OUT", the gcsim import's `skip_ticks` */
export function cloudSkips(
  { actions, hits, waits = [] }: SimulationResult,
  out: NonNullable<SimulationResult['waits']>[number]
) {
  if (!out.during) return 0
  const end = out.start + out.frames
  const skill = Math.max(
    ...[...actions, ...waits]
      .filter(
        (a) =>
          a.characterKey === KEY &&
          a.start < out.start &&
          /^[th]?E(?![a-z])/i.test(a.text)
      )
      .map((a) => a.start)
  )
  const launches = hits
    .filter((h) => h.characterKey === KEY && h.label.startsWith(CLOUD))
    .map((h) => h.t - CLOUD_TRAVEL)
    .filter((t) => t >= skill)
  const last = Math.max(...launches.filter((t) => t < out.start))
  // (half a try: pauses move a cloud a little)
  const next = Math.min(...launches.filter((t) => t >= out.start))
  const until = Math.min(end, next - CLOUD_RETRY / 2)
  let skips = 0
  for (
    let t = Number.isFinite(last) ? last + CLOUD_INTERVAL : skill + CLOUD_FIRST;
    t < until;
    t += CLOUD_RETRY
  )
    if (t >= out.start) skips++
  return skips
}

/** A time out of range still to be worked out from its tries (`outOfRangeWords`) */
export const skippedTries = (tries: number) => `OUT[skip_ticks=${tries}]`
const SKIPPED = /OUT\[skip_ticks=(\d+)\](?: W(\d+)f)?/

/**
 * A visit of hers with each `skippedTries` as the time that plays so: taken from the wait after it,
 * by when her clouds are due since her Skill
 */
export function outOfRangeWords(
  words: readonly string[],
  tooShort: () => void
): string[] {
  /** Frames since her Skill, when known, and when her next cloud is due */
  let now: number | undefined
  let due = CLOUD_FIRST
  const timed = (tries: number, wait: number) => {
    if (now !== undefined) while (due < now) due += CLOUD_INTERVAL
    const first = now === undefined ? CLOUD_INTERVAL / 2 : due - now
    const least = first + CLOUD_RETRY * (tries - 1) + 1
    if (wait < least) tooShort()
    const out = Math.min(wait, Math.round(first + CLOUD_RETRY * (tries - 0.5)))
    due += CLOUD_RETRY * tries
    return [`OUT${out}f`, ...(wait > out ? [`W${wait - out}f`] : [])]
  }
  const whole = words.join(' ')
  if (!SKIPPED.test(whole)) return [...words]
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    const tries = SKIPPED.exec(word)
    if (tries && tries[0] === word) {
      const wait = +(/^W(\d+)f$/.exec(words[i + 1] ?? '')?.[1] ?? 0)
      if (wait) i++
      out.push(...timed(+tries[1], wait))
      if (now !== undefined) now += wait
      continue
    }
    if (tries) {
      now = undefined
      out.push(
        word.replace(new RegExp(SKIPPED, 'g'), (_, n, wait) =>
          timed(+n, +(wait ?? 0)).join(' ')
        )
      )
      continue
    }
    out.push(word)
    const waited = /^W(\d+)f$/.exec(word)
    if (/^[th]?E(\[|$)/.test(word)) {
      now = now === undefined ? SKILL_LEAD : undefined
      due = CLOUD_FIRST
    } else if (now === undefined) continue
    else if (waited) now += +waited[1]
    else if (/^Q(\[|$)/.test(word)) now += BURST_LEAD
    else if (word === 'D') now += DASH_LEAD
    else now = undefined
  }
  return out
}
