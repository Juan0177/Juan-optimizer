import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** What the player set for every app that starts this program */
export interface Settings {
  /** false: nothing is counted */
  usage?: boolean
}

/** A file of this program's, where the system keeps such */
export const configFile = (name: string) =>
  join(
    process.env['XDG_CONFIG_HOME'] ||
      (process.platform === 'win32' && process.env['APPDATA']) ||
      join(homedir(), '.config'),
    'stellar-optimizer',
    name
  )
const settingsFile = () => configFile('settings.json')

export function readSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsFile(), 'utf8')) as Settings
  } catch {
    return {}
  }
}

/** Returns the file they are in */
export function changeSettings(change: Settings) {
  const file = settingsFile()
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(
    file,
    `${JSON.stringify({ ...readSettings(), ...change }, null, 2)}\n`
  )
  return file
}
