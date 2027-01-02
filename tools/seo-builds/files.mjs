/** Where the numbers of the guides are, and what else the tools here read and write */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { onlyBeta, withBeta } from '../../apps/frontend/seo/betaTeams.mts'
import {
  numbersFile,
  numbersText,
  unpackNumbers,
} from '../../apps/frontend/seo/numbersFile.mts'

export const ROOT = resolve(import.meta.dirname, '../..')
/** The beta site's numbers, with the unreleased characters and kits */
export const isBeta = process.argv.includes('--beta')
export const TEMPLATES = resolve(ROOT, 'engine/packages/sim/src/templates.json')
export const FOUND_TEAMS = resolve(ROOT, 'libs/gi/agent/src/foundTeams.json')
/** What a beta adds to them and changes */
export const FOUND_TEAMS_BETA = resolve(
  ROOT,
  'libs/gi/agent/src/foundTeamsBeta.json'
)

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

export const beta = readJson(resolve(ROOT, 'apps/frontend/beta-content.json'))

/** A file of numbers as it is, of the released game or what a beta changes of it */
const readOwn = (setting, isBeta) => {
  const file = resolve(ROOT, numbersFile(setting, isBeta))
  return existsSync(file) ? unpackNumbers(readJson(file)) : undefined
}
/** What was computed so far for a fight, if anything was: with `--beta`, what the beta site shows */
export function readNumbers(setting, { beta = isBeta } = {}) {
  const released = readOwn(setting, false)
  const changed = beta && readOwn(setting, true)
  return changed ? withBeta(released, changed) : released
}
export const writeNumbers = (setting, data) =>
  writeFileSync(
    resolve(ROOT, numbersFile(setting, isBeta)),
    numbersText(isBeta ? onlyBeta(data, readOwn(setting, false)) : data)
  )

/** "Staff of Homa" -> "StaffOfHoma" */
export const keyOf = (name) =>
  name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

const WEAPON_NAMES = readJson(
  resolve(
    ROOT,
    'libs/gi/dm-localization/assets/locales/en/weaponNames_gen.json'
  )
)
/** (a beta's weapon keeps the key it got before it had its name) */
export const weaponKeyOf = (name) =>
  Object.keys(WEAPON_NAMES).find((key) => WEAPON_NAMES[key] === name) ??
  keyOf(name)
