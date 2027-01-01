/**
 * The app's icons (libs/gi/svgicons) in the static pages: each is drawn once on a page and shown
 * from there wherever it stands.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { IconName } from './markup'

const ICONS = resolve(
  import.meta.dirname,
  '../../../libs/gi/svgicons/src/icons'
)
const OWN = {
  search:
    '<path d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 11.5L20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  reset:
    '<path d="M6.5 7.5A7.5 7.5 0 1 1 4.6 13M6.5 3.2v4.3h4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
}
const FILES: Record<Exclude<IconName, keyof typeof OWN>, string> = {
  pyro: 'Element/PyroIcon',
  hydro: 'Element/HydroIcon',
  anemo: 'Element/AnemoIcon',
  electro: 'Element/ElectroIcon',
  dendro: 'Element/DendroIcon',
  cryo: 'Element/CryoIcon',
  geo: 'Element/GeoIcon',
  sands: 'ArtifactSlot/SandsIcon',
  goblet: 'ArtifactSlot/GobletIcon',
  circlet: 'ArtifactSlot/CircletIcon',
  atk: 'Stats/AtkIcon',
  hp: 'Stats/HpIcon',
  def: 'Stats/DefIcon',
  eleMas: 'Stats/EleMasIcon',
  enerRech: 'Stats/EnerRechIcon',
  critRate: 'Stats/CritRateIcon',
  critDMG: 'Stats/CritDmgIcon',
  physical: 'Element/PhysicalIcon',
}
type FileName = keyof typeof FILES

const drawn = new Map<string, string>()
function pathsOf(name: FileName) {
  const code = readFileSync(resolve(ICONS, `${FILES[name]}.tsx`), 'utf8')
  const paths = [...code.matchAll(/<path\s+d="([^"]+)"/g)].map(
    ([, d]) => `<path d="${d!.trim()}"/>`
  )
  if (!paths.length) throw new Error(`[seo-pages] ${name} has no drawing`)
  return paths.join('')
}
function symbolOf(name: IconName) {
  const known = drawn.get(name)
  if (known) return known
  const paths =
    name in OWN ? OWN[name as keyof typeof OWN] : pathsOf(name as FileName)
  const symbol = `<symbol id="i-${name}" viewBox="0 0 24 24">${paths}</symbol>`
  drawn.set(name, symbol)
  return symbol
}

/** The drawings of the icons in a page's `html` */
export function drawingsFor(html: string) {
  const used = new Set(
    [...html.matchAll(/href="#i-(\w+)"/g)].map(([, name]) => name as IconName)
  )
  return used.size
    ? `<svg hidden>${[...used].map(symbolOf).join('')}</svg>`
    : ''
}
