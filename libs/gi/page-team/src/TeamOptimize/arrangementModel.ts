import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'

/** A stretch of frames, `end` excluded */
export interface FrameSpan {
  start: number
  end: number
}

/** Shades for a second or third member of an element, the one furthest from the team's other colours used */
const SHADES: Record<string, readonly string[]> = {
  pyro: ['#e66285', '#f08c3c', '#c4473a'],
  hydro: ['#36c2e0', '#7a70f0', '#9fc0ff'],
  electro: ['#d85fa4', '#7f6bf0', '#e3a6f2'],
  cryo: ['#34b8b0', '#8f86ef', '#c9dbf5'],
  anemo: ['#3fbf8a', '#a3d66a', '#62c7e6'],
  geo: ['#d98f3c', '#ead26e', '#b5835a'],
  dendro: ['#64b24a', '#cbcb4c', '#3f9e6e'],
}

/** A colour in OKLab, where distance follows how different two colours look */
function oklab(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
const apart = (a: string, b: string) => {
  const x = oklab(a)
  const y = oklab(b)
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

/**
 * Each member's lane colour: its element's for the first member of an element; another member
 * of it gets the element's shade that looks most unlike every colour the team already has
 */
export function memberShades(
  members: readonly CharacterKey[],
  elementColor: (characterKey: CharacterKey) => string
) {
  const shades = new Map<CharacterKey, string>()
  const firsts = new Set<string>()
  for (const characterKey of members) {
    const element = getCharEle(characterKey)
    if (firsts.has(element)) continue
    firsts.add(element)
    shades.set(characterKey, elementColor(characterKey))
  }
  for (const characterKey of members) {
    if (shades.has(characterKey)) continue
    const taken = [...shades.values()]
    const candidates = SHADES[getCharEle(characterKey)] ?? [
      elementColor(characterKey),
    ]
    const best = candidates
      .filter((c) => !taken.includes(c))
      .map((c) => ({ c, d: Math.min(...taken.map((t) => apart(c, t))) }))
      .sort((x, y) => y.d - x.d)[0]
    shades.set(characterKey, best?.c ?? elementColor(characterKey))
  }
  return shades
}

/**
 * A member's time outside its own blocks where its hits still land (its summons and effects off
 * the field, or hits arriving after it swapped out), each with those hits' frames
 */
export function idleSpans(
  blocks: readonly FrameSpan[],
  hitFrames: readonly number[],
  view: FrameSpan
): (FrameSpan & { hits: number[] })[] {
  const gaps: FrameSpan[] = []
  let at = view.start
  for (const block of [...blocks].sort((a, b) => a.start - b.start)) {
    if (block.start > at) gaps.push({ start: at, end: block.start })
    at = Math.max(at, block.end)
  }
  if (view.end > at) gaps.push({ start: at, end: view.end })
  return gaps.flatMap((gap) => {
    const hits = hitFrames.filter((t) => t >= gap.start && t < gap.end)
    return hits.length ? [{ ...gap, hits }] : []
  })
}

/** The names of the hits in a stretch, the ones that dealt the most first (by count without damage) */
export function hitNames(
  hits: readonly SimHit[],
  damage: ((hit: SimHit) => number | undefined) | undefined,
  most = 2,
  name: (hit: SimHit) => string = (hit) => hit.label
) {
  const weight = new Map<string, number>()
  for (const hit of hits) {
    const label = name(hit)
    weight.set(
      label,
      (weight.get(label) ?? 0) + (damage?.(hit) ?? hit.weight ?? 1)
    )
  }
  return [...weight]
    .sort((a, b) => b[1] - a[1])
    .slice(0, most)
    .map(([label]) => label.replace(/ \([^)]*\)$/, ''))
    .filter((label, i, all) => all.indexOf(label) === i)
}

/** The rotation's Bursts, for the markers above the ruler */
export const burstActions = (sim: SimulationResult) =>
  sim.actions.filter(
    (a) => a.frameKey?.startsWith('burst') || /^Q\b/.test(a.text)
  )

/**
 * A marker's label may run to the next marker on its row, and no further (its share of the
 * view, %)
 */
export function labelRoom(starts: readonly number[], view: FrameSpan) {
  const length = Math.max(1, view.end - view.start)
  return starts.map((start, i) => {
    const next = starts.slice(i + 1).find((s) => s > start) ?? view.end
    return ((next - start) / length) * 100
  })
}

/** The zoom steps the timeline offers (× the width that shows the whole view) */
export const ZOOM_STEPS = [1, 1.5, 2.25, 3.5, 5, 7.5, 11, 16] as const

/** The next zoom step up or down from `zoom` */
export function zoomStep(zoom: number, direction: 1 | -1) {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > zoom + 0.01) ?? zoom
  return [...ZOOM_STEPS].reverse().find((z) => z < zoom - 0.01) ?? 1
}

/** A tap: when (ms) and where (px) */
export interface Tap {
  time: number
  x: number
  y: number
}

/** A tap that makes a double-tap with the one before: soon after it and close by */
export const secondTap = (prev: Tap | undefined, next: Tap) =>
  !!prev &&
  next.time - prev.time < 350 &&
  Math.hypot(next.x - prev.x, next.y - prev.y) < 24
