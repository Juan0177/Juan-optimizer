/** How the static pages (seo/) and the calculator on one of them write numbers, stats and rotations */
import type { OtherRotation } from './facts'
import { legend as ENGLISH_LEGEND, words } from './texts/en.json'

export const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const ELEMENT_NAMES = {
  pyro: 'Pyro',
  hydro: 'Hydro',
  anemo: 'Anemo',
  electro: 'Electro',
  dendro: 'Dendro',
  cryo: 'Cryo',
  geo: 'Geo',
}
export const STAT_NAMES: Record<string, string> = {
  hp: 'HP',
  hp_: 'HP%',
  atk: 'ATK',
  atk_: 'ATK%',
  def: 'DEF',
  def_: 'DEF%',
  eleMas: 'Elemental Mastery',
  enerRech_: 'Energy Recharge',
  critRate_: 'CRIT Rate',
  critDMG_: 'CRIT DMG',
  heal_: 'Healing Bonus',
  physical_dmg_: 'Physical DMG Bonus',
  ...Object.fromEntries(
    Object.entries(ELEMENT_NAMES).map(([key, name]) => [
      `${key}_dmg_`,
      `${name} DMG Bonus`,
    ])
  ),
}
export const stat = (key: string) => STAT_NAMES[key] ?? key
/** "EM", "Pyro": where there is little room */
export const shortStat = (key: string) =>
  ({ eleMas: 'EM', enerRech_: 'ER' })[key] ??
  stat(key).replace(/ (DMG )?Bonus$/, '')

/** 75,379 (toLocaleString takes 10 ms the first time: all a request to tools/mcp-worker may) */
export const fmtInt = (n: number) =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',')
export const decimal = (n: number) => n.toFixed(1).replace(/\.0$/, '')
export const pct = (n: number) => `${decimal(n)}%`
/** "A, B and C" */
export const list = (items: readonly string[]) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** "4 Emblem of Severed Fate" or "2 Gladiator's Finale + 2 Shimenawa's Reminiscence" */
export const setsText = (sets: Record<string, number>) =>
  Object.entries(sets)
    .sort(([, a], [, b]) => b - a)
    .map(([name, count]) => `${count} ${name}`)
    .join(' + ')

/** The enemy every number here is against */
export const ENEMY = words.enemy

/** "C1 to C5", "C0, C2 and C6" */
export function constellationsText(constellations: readonly number[]) {
  const runs: number[][] = []
  for (const c of constellations) {
    const run = runs.at(-1)
    if (run?.at(-1) === c - 1) run.push(c)
    else runs.push([c])
  }
  return list(
    runs.flatMap((run) =>
      run.length > 2
        ? [`C${run[0]} to C${run.at(-1)}`]
        : run.map((c) => `C${c}`)
    )
  )
}

/** Where a rotation does more than the team's own: "at C1 to C6, with Engulfing Lightning at C0 to C6" */
export function rotationUse(
  { free, withWeapon }: OtherRotation,
  weapon?: { name: string }
) {
  const [without, on] = [free, withWeapon].map(
    (at) => at && `at ${constellationsText(at)}`
  )
  if (without === on) return `${without}, with or without ${weapon?.name}`
  return [without, on && `with ${weapon?.name} ${on}`]
    .filter(Boolean)
    .join(', ')
}

/** What can stand in a rotation, and how it reads */
const NOTATION: Record<keyof typeof ENGLISH_LEGEND, RegExp> = {
  E: /(?<!h)E\b/,
  hE: /\bhE/,
  Q: /\bQ/,
  N: /\bN\d/,
  CA: /(?<![A-Za-z])CA?\b/,
  CD: /\bCD\b/,
  C2D: /\bC\d+D/,
  CF: /\bC\d*F/,
  P: /\b[HL]?P\b/,
  D: /\bD\b/,
  J: /\bJ\b/,
  WK: /\bWK/,
  W: /\bW\d/,
  ready: /\?/,
  else: /\?\//,
  again: /!/,
  times: /\d\[/,
  bullets: /bullets=/,
  weakspot: /weakspot/,
}
/** What the signs in the rotations are, each as `reads` has it */
export const legendIn = (
  reads: typeof ENGLISH_LEGEND,
  ...rotations: (string | undefined)[]
) => {
  const written = rotations.join(' ')
  const used = Object.entries(NOTATION).filter(([, sign]) => sign.test(written))
  return used.map(([name]) => reads[name as keyof typeof reads]).join(' ')
}
export const legend = (...rotations: (string | undefined)[]) =>
  legendIn(ENGLISH_LEGEND, ...rotations)
