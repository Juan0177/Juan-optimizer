import { isAnother, isOnlyTakenOff } from './compare'
import { kindOf, lastEditOf, type Texts } from './entries'
import {
  type Fields,
  isFields,
  isSame,
  isSameText,
  parsed,
  unescaped,
} from './json'
import { marked, ROTATIONS, settingsOf, teamWith, weightOf } from './team'

/*
 * One database changed on two devices, put together entry by entry (an artifact, a team, a
 * character...: the storage's keys, each with its JSON). What only one of them changed is taken as
 * it is there; where both changed the same entry, each field the same way, and the newer change
 * where both changed that too (a team: see `team.ts`). An entry deleted on one and changed on the
 * other stays.
 *
 * Two different databases (another one was put in the place of this one) are not put together: one
 * of them is taken as it is.
 */

export interface Sides {
  /** What both were made from (without it, what only one of them has is new there) */
  origin: Texts
  here: Texts
  drive: Texts
}

/** Fields that only make sense together: taken from one side, never mixed */
const TOGETHER: Readonly<Record<string, readonly string[]>> = {
  artifact: [
    'setKey',
    'rarity',
    'level',
    'slotKey',
    'mainStatKey',
    'substats',
    'unactivatedSubstats',
    'totalRolls',
    'elixirCrafted',
  ],
  weapon: ['key', 'level', 'ascension'],
  char: ['key', 'level', 'ascension'],
  generatedBuildList: ['builds', 'buildDate'],
}
/** The parts of a team: what one is changed in is kept with it */
const TEAM_PARTS = new Set(['teamchar', 'build', 'buildTc', 'optConfig'])
const TEAMS = new Set(['team', 'teamchar'])

export function merged(sides: Sides): Map<string, string> {
  const { origin, here, drive } = sides
  const lead = lastEditOf(here) - lastEditOf(drive) || orderOf(here, drive)
  if (isAnother(here, drive)) return new Map(takenWhole(sides, lead))
  const result = new Map<string, string>()
  const kept: string[] = []
  const changed = { here: false, drive: false }
  for (const key of new Set([...drive.keys(), ...here.keys()])) {
    const mine = here.get(key)
    const theirs = drive.get(key)
    const before = origin.get(key)
    let text: string | undefined
    if (isSameText(mine, theirs)) text = mine
    else if (isSameText(mine, before)) {
      text = theirs
      changed.drive = true
    } else if (isSameText(theirs, before)) {
      text = mine
      changed.here = true
    } else if (mine === undefined || theirs === undefined) {
      text = mine ?? theirs
      if (before && text && isOnlyTakenOff(before, text)) text = undefined
      else kept.push(key)
    } else {
      text = bothChanged(key, before, mine, theirs, lead)
      changed.here = changed.drive = true
    }
    if (text !== undefined) result.set(key, text)
  }
  if (kept.length) keepWithTheirs(kept, result, sides)
  if (kept.length || (changed.here && changed.drive))
    settleGear(result, sides, lead)
  return result
}

/** Which of two that were last changed at the same time counts as the newer: on every device the same */
function orderOf(a: Texts, b: Texts) {
  for (const key of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const [first = '', second = ''] = [a.get(key), b.get(key)]
    if (!isSameText(first, second))
      return unescaped(first) > unescaped(second) ? 1 : -1
  }
  return 0
}

/** The one that took the place of what was there before, else the newer one */
function takenWhole({ origin, here, drive }: Sides, lead: number) {
  const isHereNew = isAnother(origin, here)
  if (isHereNew !== isAnother(origin, drive)) return isHereNew ? here : drive
  return lead > 0 ? here : drive
}

/**
 * An entry kept though it was deleted on one side: so is what it uses that went with it (a build's
 * artifacts), and the team it is a part of
 */
function keepWithTheirs(
  kept: readonly string[],
  result: Map<string, string>,
  { here, drive }: Sides
) {
  const gone = new Map<string, string>()
  for (const [key, text] of [...drive, ...here])
    if (!result.has(key)) gone.set(key, text)
  const queue = [...kept]
  for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
    const text = result.get(key) ?? ''
    const isPart = TEAM_PARTS.has(kindOf(key))
    for (const [other, otherText] of gone) {
      const isNeeded =
        text.includes(`"${other}"`) ||
        (isPart && TEAMS.has(kindOf(other)) && otherText.includes(`"${key}"`))
      if (!isNeeded) continue
      result.set(other, otherText)
      gone.delete(other)
      queue.push(other)
    }
  }
}

/** Each device put another piece on in the same place: the newer change stays on */
function settleGear(
  result: Map<string, string>,
  { origin, here, drive }: Sides,
  lead: number
) {
  const [newer, older] = lead > 0 ? [here, drive] : [drive, here]
  const locationIn = (texts: Texts, key: string) => {
    const value = parsed(texts.get(key))
    return isFields(value) ? value['location'] : undefined
  }
  const rankOf = (key: string, location: unknown) => {
    if (locationIn(origin, key) === location) return 0
    return locationIn(newer, key) === location
      ? 2
      : locationIn(older, key) === location
        ? 1
        : 0
  }
  const worn = new Map<string, { key: string; piece: Fields }>()
  for (const [key, text] of [...result]) {
    const kind = kindOf(key)
    if (kind !== 'artifact' && kind !== 'weapon') continue
    const piece = parsed(text)
    if (!isFields(piece) || !piece['location']) continue
    const { location } = piece
    const place = `${location} ${kind === 'weapon' ? kind : piece['slotKey']}`
    const other = worn.get(place)
    worn.set(place, { key, piece })
    if (!other) continue
    const isOver =
      rankOf(key, location) - rankOf(other.key, location) ||
      (key > other.key ? 1 : -1)
    const off = isOver > 0 ? other : { key, piece }
    if (off.key === key) worn.set(place, other)
    result.set(off.key, JSON.stringify({ ...off.piece, location: '' }))
  }
}

function fieldsOf(
  first: Fields,
  second: Fields,
  pick: (field: string) => unknown
): Fields {
  const result: Fields = {}
  for (const field of new Set([
    ...Object.keys(first),
    ...Object.keys(second),
  ])) {
    const value = pick(field)
    if (value !== undefined) result[field] = value
  }
  return result
}

function bothChanged(
  key: string,
  beforeText: string | undefined,
  hereText: string,
  driveText: string,
  lead: number
): string {
  const here = parsed(hereText)
  const drive = parsed(driveText)
  if (!isFields(here)) return driveText
  if (!isFields(drive)) return hereText
  const isNewer = (editLead(here, drive) || lead) > 0
  const parsedBefore = parsed(beforeText)
  const before = isFields(parsedBefore) ? parsedBefore : {}
  if (kindOf(key) !== 'team') {
    const together = [{ fields: TOGETHER[kindOf(key)] ?? [], isNewer }]
    return JSON.stringify(put({ before, here, drive }, isNewer, together))
  }
  const sides = {
    before: settingsOf(before),
    here: settingsOf(here),
    drive: settingsOf(drive),
  }
  const rotations = ROTATIONS.map((rotation) => {
    const weights = [sides.here, sides.drive].map((side) =>
      weightOf(rotation, sides.before, side)
    )
    const more = weights[0] - weights[1]
    return { fields: rotation.fields, isNewer: more ? more > 0 : isNewer }
  })
  return JSON.stringify(teamWith(put(sides, isNewer, rotations)))
}

/** Puts one entry together, field by field; those of a group from one side */
function put(
  { before, here, drive }: { before: Fields; here: Fields; drive: Fields },
  isNewer: boolean,
  together: readonly { fields: readonly string[]; isNewer: boolean }[]
): Fields {
  const takesHere = (
    pick: (side: Fields) => unknown,
    isHereNewer: boolean
  ): boolean => {
    const [was, mine, theirs] = [before, here, drive].map(pick)
    return isSame(theirs, was) || (!isSame(mine, was) && isHereNewer)
  }
  const isHere = new Map<string, boolean>()
  for (const group of together) {
    const takes = takesHere(
      (side) => group.fields.map((field) => side[field]),
      group.isNewer
    )
    for (const field of group.fields) isHere.set(field, takes)
  }
  const [first, second] = isNewer ? [here, drive] : [drive, here]
  return fieldsOf(first, second, (field) =>
    (isHere.get(field) ?? takesHere((side) => side[field], isNewer))
      ? here[field]
      : drive[field]
  )
}

/** How much later the entry here was changed, where it says so (a team does) */
function editLead(here: Fields, drive: Fields): number {
  const mine = here['lastEdit']
  const theirs = drive['lastEdit']
  return typeof mine === 'number' && typeof theirs === 'number'
    ? mine - theirs
    : 0
}

/**
 * What Drive has, with the changes from `before` to `here`: the two are how this site reads it. What
 * it can't read of an entry changed here (one of a newer version of the site, or beta content on the
 * released one) stays as Drive has it
 */
export function withChanges(
  drive: Texts,
  before: Texts,
  here: Texts
): Map<string, string> {
  const result = new Map<string, string>()
  for (const key of new Set([...drive.keys(), ...here.keys()])) {
    const mine = here.get(key)
    const mineBefore = before.get(key)
    const theirs = drive.get(key)
    let text = mine
    if (isSameText(mine, mineBefore)) text = theirs
    else if (mine && mineBefore && theirs && !isSameText(theirs, mineBefore)) {
      const all = carried(parsed(mineBefore), parsed(mine), parsed(theirs))
      const isTeam = kindOf(key) === 'team' && isFields(all)
      text = JSON.stringify(isTeam ? marked(all) : all)
    }
    if (text !== undefined) result.set(key, text)
  }
  return result
}
function carried(before: unknown, here: unknown, drive: unknown): unknown {
  if (isSame(here, before)) return drive
  if (isSame(drive, before)) return here
  if (isFields(before) && isFields(here) && isFields(drive))
    return fieldsOf(drive, here, (field) =>
      carried(before[field], here[field], drive[field])
    )
  if (
    Array.isArray(before) &&
    Array.isArray(here) &&
    Array.isArray(drive) &&
    before.length === here.length &&
    here.length === drive.length
  )
    return here.map((value, i) => carried(before[i], value, drive[i]))
  return here
}
