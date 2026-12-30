/*
 * A team's text in the storage: its JSON, with its Team Optimize settings last, between two marks.
 * They are nearly all of the text (the attack lists), and most pages need no team's: a database
 * opens without reading them, and the team's `teamOpt` is worked out once it is asked for.
 *
 * To any other reader it is the team's plain JSON. One saved by an older version has no marks (it
 * leaves out the fields it does not know): the settings are looked for in it, which takes longer,
 * so it gets its marks when the page is idle (`tidyNextTeam`).
 *
 * It is written in letters of one byte (`narrow`): the app holds the text of every team, and one
 * Korean letter in a name makes a browser keep all of it at two bytes a letter.
 */
import type { DBStorage } from '@genshin-optimizer/common/database'
import { DBCachedStorage } from '@genshin-optimizer/common/database'
import { deepFreeze } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { Team } from './Team'
import type { TeamOpt } from './TeamOpt'
import { membersAttacksOnly } from './teamAttacks'
import { teamOptText, validateTeamOpt } from './teamOptSchema'

const FROM = ',"teamOptFrom":1,"teamOpt":'
const TO = ',"teamOptTo":1}'
const PLAIN = ',"teamOpt":'

interface TeamText {
  /** The JSON of the team without its settings */
  fields: string
  /** That of its settings (undefined: it has none) */
  settings?: string
  isMarked: boolean
}

export function splitTeamText(text: string): TeamText {
  // (with anything after the last mark, something else wrote the text: it is looked through)
  const from = text.endsWith(TO) ? text.indexOf(FROM) : -1
  if (from >= 0)
    return {
      fields: `${text.slice(0, from)}}`,
      settings: text.slice(from + FROM.length, -TO.length),
      isMarked: true,
    }
  const found = findSettings(text)
  if (!found) return { fields: text, isMarked: true }
  const [start, end] = found
  return {
    fields: text.slice(0, start) + text.slice(end),
    settings: text.slice(start + PLAIN.length, end),
    isMarked: false,
  }
}

const [QUOTE, COMMA, OPEN_LIST, BACKSLASH, CLOSE_LIST, OPEN, CLOSE] = [
  ...'",[\\]{}',
].map((char) => char.charCodeAt(0))

/** Where a team's own field `,"teamOpt":{…}` starts and ends in its JSON */
function findSettings(text: string): [start: number, end: number] | undefined {
  let depth = 0
  let start = -1
  let isQuoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    if (isQuoted) {
      if (char === BACKSLASH) i++
      else if (char === QUOTE) isQuoted = false
    } else if (char === QUOTE) isQuoted = true
    else if (char === OPEN || char === OPEN_LIST) depth++
    else if (char === CLOSE || char === CLOSE_LIST) {
      depth--
      if (depth === 1 && start >= 0) return [start, i + 1]
    } else if (char === COMMA && depth === 1 && text.startsWith(`${PLAIN}{`, i))
      start = i
  }
  return undefined
}

/** Letters that take two bytes in memory, and the rest of their text with them */
const WIDE = /[\u0100-\uffff]/g

export const isWide = (text: string) => text.search(WIDE) >= 0

/** JSON that says the same with none of them: `\u4e2d` for one */
export function narrow(json: string) {
  const text = json.replace(
    WIDE,
    (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`
  )
  // (made anew from its bytes: put together from wide strings, a text stays wide)
  return new TextDecoder().decode(new TextEncoder().encode(text))
}

/** A team's text in today's form */
const joined = (fields: string, settings: string | undefined) =>
  settings === undefined
    ? narrow(fields)
    : `${narrow(fields).slice(0, -1)}${FROM}${narrow(settings)}${TO}`

/** The settings' text of the teams opened from it: a part of the text that the storage holds */
const settingsTexts = new WeakMap<Team, string>()

/** `team` is saved as `text` now: the one it was opened from is let go */
export function savedAs(team: Team, text: string) {
  if (!settingsTexts.has(team)) return
  const { settings } = splitTeamText(text)
  if (settings !== undefined) settingsTexts.set(team, settings)
}

/**
 * `team` (as opened, without its settings) frozen, with `teamOpt` read from its text on first use:
 * checked and frozen then, and the same object from there on
 */
export function openedTeam(
  team: Team,
  settings: string | undefined,
  members: readonly CharacterKey[]
): Team {
  if (settings === undefined) return deepFreeze(team)
  let teamOpt: TeamOpt | undefined
  let isRead = false
  for (const field of Object.values(team)) deepFreeze(field, 4)
  Object.defineProperty(team, 'teamOpt', {
    enumerable: true,
    get: () => {
      if (!isRead) {
        isRead = true
        const valid = validateTeamOpt(parsedJson(settingsTexts.get(team)!))
        teamOpt =
          valid &&
          deepFreeze(
            members.length ? membersAttacksOnly(valid, members) : valid,
            4
          )
      }
      return teamOpt
    },
  })
  settingsTexts.set(team, settings)
  return Object.freeze(team)
}

/**
 * Puts the next team of `keys` (taken off it) that an older version saved into today's form, from
 * its text as it is saved now (another tab may have changed the team). False when none is left
 */
export function tidyNextTeam(
  storage: DBStorage,
  keys: string[],
  teamOf: (key: string) => Team | undefined
): boolean {
  if (!(storage instanceof DBCachedStorage)) return false
  for (let key = keys.pop(); key; key = keys.pop()) {
    const text = storage.getString(key) ?? ''
    const { fields, settings, isMarked } = splitTeamText(text)
    if (isMarked && !isWide(text)) continue
    const tidied = joined(fields, settings)
    storage.rewrite(key, tidied)
    const team = teamOf(key)
    // (not where the storage kept its text, or got another tab's since the team was opened)
    if (
      team &&
      settingsTexts.get(team) === settings &&
      storage.getString(key) === tidied
    )
      savedAs(team, tidied)
    return true
  }
  return false
}

/** Whether a team's settings may have `text` in their JSON: settings not read yet stay so */
export const settingsMayHave = (team: Team, text: string) =>
  settingsTexts.get(team)?.includes(text) ?? !!team.teamOpt

/** A team's text for the storage (`team`: as the storage keeps it, or as the app has it) */
export function teamText(team: Team & { id?: string }): string {
  const fields: Record<string, unknown> = {}
  for (const key of Object.keys(team) as (keyof typeof team)[])
    if (key !== 'id' && key !== 'teamOpt') fields[key] = team[key]
  return joined(
    JSON.stringify(fields),
    settingsTexts.get(team) ?? (team.teamOpt && teamOptText(team.teamOpt))
  )
}

export function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
