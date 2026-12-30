import { hasSameMeta, kindOf, META, type Texts } from './entries'
import {
  type Fields,
  fieldsIn,
  isFields,
  isSame,
  isSameText,
  parsed,
} from './json'
import { changedByPlayer, settingsOf } from './team'

/*
 * What a sync takes away: a change that gave way to a newer one, or most of a database. Whatever has
 * that is kept for a while (`Version.replaces`).
 */

/** Found again by a run, or no loss: the results of an optimization, the order of the teams */
const NO_LOSS = new Set([
  'generatedBuildList',
  'pandoGeneratedBuildList',
  'display',
])
/** What the site sets as it saves something else */
const BY_ITSELF = new Set([
  'lastEdit',
  'updatedAt',
  'generatedBuildListId',
  'equipmentUndo',
  'savedOptimization',
])
/** An entry's fields; a team's settings, one by one */
const fieldsAt = (key: string, text: string): Fields =>
  kindOf(key) === 'team' ? settingsOf(fieldsIn(text)) : fieldsIn(text)
/** The fields that the player changed */
const changesIn = (key: string, before: Fields, now: Fields) =>
  (kindOf(key) === 'team'
    ? changedByPlayer(before, now)
    : [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(
        (field) => !isSame(before[field], now[field])
      )
  ).filter((field) => !BY_ITSELF.has(field))

/** Whether something that was changed from `before` to `changed` is not in `after` */
export function isReplaced(before: Texts, changed: Texts, after: Texts) {
  for (const [key, text] of changed) {
    const was = before.get(key)
    const now = after.get(key)
    if (NO_LOSS.has(kindOf(key))) continue
    if (isSameText(text, was) || isSameText(text, now)) continue
    if (now === undefined) {
      if (was === undefined || !isOnlyTakenOff(was, text)) return true
      continue
    }
    const [old, mine, next] = [was ?? '', text, now].map((side) =>
      fieldsAt(key, side)
    )
    if (
      changesIn(key, old, mine).some(
        (field) => !isSame(mine[field], next[field])
      )
    )
      return true
  }
  return false
}

/** Whether `after` is something else to the player (not only written in another way) */
export function hasNews(before: Texts, after: Texts) {
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const [was, now] = [before.get(key), after.get(key)]
    if (isSameText(was, now)) continue
    if (was === undefined || now === undefined) return true
    if (changesIn(key, fieldsAt(key, was), fieldsAt(key, now)).length)
      return true
  }
  return false
}

/**
 * Whether anything was changed from `before` to `now`, other than by the pages as they opened (see
 * `team.ts`). `byPages`: the teams that were found to be so before, as they were then
 */
export function isChanged(
  before: Texts,
  now: Texts,
  byPages: Map<string, string> = new Map()
) {
  if (before.size !== now.size) return true
  for (const [key, text] of now) {
    const was = before.get(key)
    if (isSameText(text, was) || byPages.get(key) === text) continue
    if (was === undefined) return true
    if (key === META) {
      if (hasSameMeta(before, now)) continue
      return true
    }
    if (kindOf(key) !== 'team') return true
    if (changedByPlayer(fieldsAt(key, was), fieldsAt(key, text)).length)
      return true
    byPages.set(key, text)
  }
  return false
}

/** Gear that another piece took the place of: that is no change of its own */
export function isOnlyTakenOff(beforeText: string, text: string) {
  const [before, now] = [parsed(beforeText), parsed(text)]
  return (
    isFields(before) &&
    isFields(now) &&
    !!before['location'] &&
    !now['location'] &&
    isSame({ ...before, location: '' }, { ...now, location: '' })
  )
}

/**
 * What an entry is, and stays. Its id does not tell: an older one is a number (`artifact_12`), and
 * stands for something else in another database
 */
const NATURE: Readonly<Record<string, readonly string[]>> = {
  artifact: ['setKey', 'slotKey', 'mainStatKey', 'rarity'],
  weapon: ['key'],
  teamchar: ['key'],
  build: ['characterKey'],
  buildTc: ['characterKey'],
}
function isSameThing(key: string, text: string, other: string) {
  const nature = NATURE[kindOf(key)]
  if (text === other || !nature) return true
  const [a, b] = [fieldsIn(text), fieldsIn(other)]
  return nature.every((field) => a[field] === b[field])
}

/** Whether two are different databases, not one that was changed: their ids stand for other things */
export function isAnother(a: Texts, b: Texts) {
  let same = 0
  let other = 0
  for (const [key, text] of a) {
    const theirs = b.get(key)
    if (theirs === undefined || !NATURE[kindOf(key)]) continue
    if (isSameThing(key, text, theirs)) same++
    else other++
  }
  return other > same
}

const COUNTED = new Set(['char', 'artifact', 'weapon', 'team'])
/** More than this part of what was there, and more than one or two (a small database) */
const MUCH = 0.3
const FEW = 2
/** Whether much of what was there `before` is gone */
export function isMuchGone(before: Texts, after: Texts) {
  let all = 0
  let gone = 0
  for (const [key, text] of before) {
    if (!COUNTED.has(kindOf(key))) continue
    all++
    const now = after.get(key)
    if (now === undefined || !isSameThing(key, text, now)) gone++
  }
  return gone > Math.max(all * MUCH, FEW)
}
