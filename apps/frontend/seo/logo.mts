/** The head of the static pages starts as the app's does (src/app/Header.tsx): its logo, and on the beta its name */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { esc } from './words'

const APP = resolve(import.meta.dirname, '../src/app')
const source = readFileSync(resolve(APP, 'go_logo.svg'))
const hash = createHash('sha1').update(source).digest('hex').slice(0, 8)
const file = `assets/logo-${hash}.svg`

/** By address, from the site's root */
export const logoFiles: [string, Uint8Array][] = [[file, source]]

/** The drawing in the app's component, as HTML */
const cap = readFileSync(resolve(APP, 'HolidayCap.tsx'), 'utf8')
  .match(/<defs>[\s\S]*(?=<\/Box>)/)![0]
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/className="[^"]*"/g, '')
  .replaceAll('stopColor', 'stop-color')
  .replace(/\s+/g, ' ')

/** `up` leads from the page to the site's root, `home` to the app. The cap is for the holidays (HEADER in shell.mts) */
export const logo = (name: string, up: string, home: string, beta?: string) =>
  `<a class="brand" href="${home}"><img src="${up}${file}" alt="${esc(name)}" width="188" height="22" /><svg class="cap" viewBox="0 0 40 34" aria-hidden="true" hidden>${cap}</svg></a>${beta ? `<span class="beta">${esc(beta)}</span>` : ''}`
