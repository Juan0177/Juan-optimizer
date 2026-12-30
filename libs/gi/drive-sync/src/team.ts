import { type Fields, isFields, isSame } from './json'

/*
 * A team, setting by setting: what two devices changed in it is put together for each of them. Only
 * the rotation of a tab stays in one piece: its text, the attacks it was played into and the Energy
 * worked out from those say nothing without each other.
 *
 * Its pages change a team too, as they open: they play its rotation again (a member has other gear
 * now) and work out its Energy. That is no change of the player's: it never wins over one, and any
 * device does it by itself.
 */

/** The parts of a team that have settings of their own */
const PARTS = new Set([
  'rotationDocuments',
  'rotationDocuments.inventory',
  'rotationDocuments.kqm',
  'teamOpt',
  'teamOpt.energyCalculator',
  'teamOpt.kqm',
  'teamOpt.kqm.energyCalculator',
])
/** The marks around `teamOpt` in a team's text (`teamText` of the database): no settings */
const MARKS = new Set(['teamOptFrom', 'teamOptTo'])

/** Its settings, each by its path: `name`, `teamOpt.keep`, `rotationDocuments.kqm.Text`... */
export function settingsOf(team: Fields, part = ''): Fields {
  const settings: Fields = {}
  for (const [field, value] of Object.entries(team)) {
    const path = part + field
    if (!PARTS.has(path)) {
      if (!MARKS.has(path)) settings[path] = value
    } else if (isFields(value))
      Object.assign(settings, settingsOf(value, `${path}.`))
  }
  return settings
}
/** The team with these settings */
export function teamWith(settings: Fields): Fields {
  const team: Fields = {}
  for (const [path, value] of Object.entries(settings)) {
    const parts = path.split('.')
    const field = parts.pop()!
    let part = team
    for (const name of parts) part = (part[name] ??= {}) as Fields
    part[field] = value
  }
  return marked(team)
}
/** A team as the database writes it: `teamOpt` last, between its marks */
export function marked({
  teamOptFrom: _from,
  teamOpt,
  teamOptTo: _to,
  ...fields
}: Fields): Fields {
  return isFields(teamOpt)
    ? { ...fields, teamOptFrom: 1, teamOpt, teamOptTo: 1 }
    : fields
}

const all = (part: string, ...fields: string[]) =>
  fields.map((field) => `${part}.${field}`)

/** What belongs to a tab's rotation */
function rotationIn(document: string, settings: string) {
  const [text, timing, ...others] = all(
    document,
    'Text',
    'Timing',
    'Opener',
    'UseAttacks'
  )
  const played = [
    ...all(document, 'Cons', 'Members', 'Cadence', 'Enemy', 'Copied', 'Played'),
    ...all(
      settings,
      'attacks',
      'rotationBuffs',
      'rotationTime',
      'onField',
      'teamConditional',
      'passives',
      'energyRotation'
    ),
    // (its other fields are the fight's, set by hand)
    ...all(
      `${settings}.energyCalculator`,
      'rotationTime',
      'electroInterval',
      'nightsoulBursts',
      'members',
      'opening',
      'timeline',
      'edited',
      'favoniusCrit'
    ),
  ]
  return {
    text,
    timing,
    others,
    /** What a page changes by itself as it plays the rotation */
    played,
    fields: [text, timing, ...others, ...played],
  }
}
type Rotation = ReturnType<typeof rotationIn>
/** Team optimize's, and the KQM tab's */
export const ROTATIONS: readonly Rotation[] = [
  rotationIn('rotationDocuments.inventory', 'teamOpt'),
  rotationIn('rotationDocuments.kqm', 'teamOpt.kqm'),
]
const BY_PAGES = new Set([
  ...ROTATIONS.flatMap(({ played }) => played),
  'teamOpt.energySource',
  'teamOpt.kqm.energySource',
  'teamOpt.kqm.energyRecharge',
])
const TIMINGS = new Set(ROTATIONS.map(({ timing }) => timing))
/** Whether a page may have changed it by itself (also what had no value: it fills in the defaults) */
const isByPage = (path: string, before: Fields) =>
  BY_PAGES.has(path) ||
  (before[path] === undefined &&
    (path.startsWith('teamOpt.') || TIMINGS.has(path)))

/** (an empty text is none) */
const isSameIn = (path: string, a: Fields, b: Fields) =>
  isSame(
    a[path] === '' ? undefined : a[path],
    b[path] === '' ? undefined : b[path]
  )
const isEdited = (before: Fields, now: Fields) =>
  before['lastEdit'] !== now['lastEdit']

/**
 * How much a change to a rotation counts: another one was written (3), or it was set otherwise (2),
 * or it may have been (1: the player edited the team), or its page played it again (0)
 */
export function weightOf(
  { text, timing, others }: Rotation,
  before: Fields,
  now: Fields
) {
  if (!isSameIn(text, before, now)) return 3
  const isSet = [...others, ...(before[timing] ? [timing] : [])]
  if (isSet.some((path) => !isSameIn(path, before, now))) return 2
  return isEdited(before, now) ? 1 : 0
}

/** The settings that the player changed, as far as can be told: not what the pages did by themselves */
export function changedByPlayer(before: Fields, now: Fields): string[] {
  const changed = [
    ...new Set([...Object.keys(before), ...Object.keys(now)]),
  ].filter((path) => !isSameIn(path, before, now))
  if (isEdited(before, now)) return changed
  const written = ROTATIONS.filter(
    (rotation) => weightOf(rotation, before, now) > 0
  ).flatMap(({ fields }) => fields)
  return changed.filter(
    (path) => written.includes(path) || !isByPage(path, before)
  )
}
