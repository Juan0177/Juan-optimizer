// juanlab: find the best teams, the rotation of a candidate team
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import {
  gcsimFieldLost,
  memberSteps,
  rotationTemplates,
  supportPart,
  swapRotationMembers,
} from '@genshin-optimizer/engine/sim'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { swapsForCombo } from '@genshin-optimizer/gi/team-play'
import type { i18n } from 'i18next'
import { comboMainMember } from '../kqmVersionCombos'
import { memberNamesOf } from '../memberNames'
import {
  kqmRotationId,
  manualAttacksKey,
  readStored,
  writtenRotationOf,
} from '../rotationStore'
import { templateText } from '../rotationText'
import type { FirstRotationStart } from './firstRotations'
import { playProblems } from './playCheck'
import type { RotationLibrary } from './rotationLibrary'

export type Constellations = Partial<Record<CharacterKey, number>>

/** Plays a rotation (names: the character keys) at the members' constellations; about 25 ms */
export type RotationCheck = typeof playProblems

export interface ChosenRotation {
  /** With the members' names as the page shows them, as is `opener` ('' without one) */
  text: string
  opener: string
  kind: 'written' | 'template' | 'library' | 'adapted'
  /** Where it comes from; adapted: the team it was adapted from (never a link) */
  source?: { name: string; url?: string; author?: string }
  adaptedFrom?: CharacterKey[]
  /** How long it plays (a template's: all of its rotations); not known for the written one */
  seconds?: number
  /** Written at higher constellations, but plays clean at the members': theirs there, only those */
  writtenAt?: Constellations
  /** Its opener is the first rotation the Stygian page chose (`firstRotationsOf`) */
  first?: FirstRotation
}

/** A first rotation as a Stygian fight plays it: from no Energy */
export interface FirstRotation {
  /** What it plays before the loop, from a guide (names as the page shows them) */
  start?: {
    text: string
    guide: string
    site?: FirstRotationStart['site']
    team?: CharacterKey[]
  }
  /** It has Bursts that take no Energy: played as written, not without its Bursts */
  hasBursts?: boolean
}

export interface RotationArgs {
  database: ArtCharDatabase
  openTeamId: string
  main: CharacterKey
  /** The main first */
  members: readonly CharacterKey[]
  /** The members' real ones (a missing one: 0) */
  constellations: Constellations
  library: RotationLibrary
  names: { i18n: i18n; gender: GenderKey }
  /** For tests */
  check?: RotationCheck
}

/** A rotation for a main's team, its steps led by the character keys */
export interface MainRotation {
  kind: 'written' | 'template' | 'library'
  members: readonly CharacterKey[]
  text: string
  opener?: string
  seconds?: number
  constellations: Constellations
  /** The source's own DPS (library only) */
  dps?: number
  source?: ChosenRotation['source']
}

/** A choice in steps, one per rotation played, so that a search can let the page run between them */
export type Choice = Generator<void, ChosenRotation | undefined, void>

/** How many nearest teams an adapted rotation is tried from */
const MAX_DONORS = 5
/** A donor this many times longer than the shortest at its distance is tried after the others */
const LONG_DONOR = 1.4

/** How many of the library's rotations have to play a support part for it to be a member's usual one */
const USUAL_FROM = 3
/** A part of its own rotation only: a condition, a choice, a wait or an attack's own settings */
const OWN_ROTATION = /[{}|:[\]]|\bW\d/

const usualParts = new WeakMap<RotationLibrary, Map<CharacterKey, string>>()

/** What the library's rotations have a support play most, in one step; undefined: too few do */
function usualPart(
  library: RotationLibrary,
  characterKey: CharacterKey
): string | undefined {
  const parts = new Map<string, number>()
  for (const teams of Object.values(library))
    for (const { members, main, text } of Object.values(teams).flat()) {
      if (main === characterKey || !members.includes(characterKey)) continue
      const steps = memberSteps(text, keyNames(members), characterKey)
      const part = steps.length === 1 ? steps[0]?.trim() : undefined
      if (part && !OWN_ROTATION.test(part))
        parts.set(part, (parts.get(part) ?? 0) + 1)
    }
  const [most] = [...parts].sort((a, b) => b[1] - a[1])
  return most && most[1] >= USUAL_FROM ? most[0] : undefined
}

/**
 * What a companion plays in a rotation adapted to it: its part in the templates; with none of them
 * having it as a support, its usual one in the library ("E LP Q" for Xianyun, whose Skill gives no
 * particles without the plunge), and "E Q" only for want of any
 */
export function companionPart(
  library: RotationLibrary,
  characterKey: CharacterKey
): string {
  const inTemplates = rotationTemplates.some(
    (t) => t.characterKey !== characterKey && t.members.includes(characterKey)
  )
  if (inTemplates) return supportPart(characterKey)
  let known = usualParts.get(library)
  if (!known) usualParts.set(library, (known = new Map()))
  let part = known.get(characterKey)
  if (part === undefined) {
    part = usualPart(library, characterKey) ?? supportPart(characterKey)
    known.set(characterKey, part)
  }
  return part
}

const keyNames = (members: readonly CharacterKey[]): RotationMember[] =>
  members.map((characterKey) => ({ characterKey, name: characterKey }))

const namesOf = (
  members: readonly CharacterKey[],
  { i18n, gender }: RotationArgs['names']
) =>
  memberNamesOf(
    members.map((characterKey) => ({ characterKey })),
    i18n,
    gender
  )

const sameMembers = (a: readonly CharacterKey[], b: readonly CharacterKey[]) =>
  a.length === b.length && a.every((k) => b.includes(k))

/** The open team's members and KQM rotation; undefined when none is written (or attacks are entered by hand) */
export function openRotation(database: ArtCharDatabase, openTeamId: string) {
  const rid = kqmRotationId(openTeamId)
  const { text, opener } = writtenRotationOf(database, rid)
  if (!text.trim() || readStored(database, manualAttacksKey(rid)) === '1')
    return undefined
  const members = teamOptMembers(database, openTeamId).map(
    (m) => m.characterKey
  )
  return { members, text, opener }
}

/** Every rotation there is with this main: the open team's when it is its main too, the templates', the library's */
export function rotationsOfMain({
  database,
  openTeamId,
  main,
  library,
  names,
}: Pick<
  RotationArgs,
  'database' | 'openTeamId' | 'main' | 'library' | 'names'
>): MainRotation[] {
  const out: MainRotation[] = []
  const open = openRotation(database, openTeamId)
  if (open && comboMainMember(database, openTeamId, names) === main) {
    const written = namesOf(open.members, names)
    const keys = keyNames(open.members)
    out.push({
      kind: 'written',
      members: open.members,
      text: templateText(open.text, keys, written),
      opener: templateText(open.opener, keys, written),
      constellations: {},
    })
  }
  for (const t of rotationTemplates)
    if (t.characterKey === main)
      out.push({
        kind: 'template',
        members: t.members,
        text: t.text,
        opener: t.opener,
        seconds: t.seconds,
        constellations: t.checked?.constellations ?? {},
        source: t.source,
      })
  for (const list of Object.values(library[main] ?? {}))
    for (const r of list) out.push({ kind: 'library', ...r })
  return out
}

/** How many constellations above the members' a rotation was written at, over `members` */
export const constellationsAbove = (
  written: Constellations,
  members: readonly CharacterKey[],
  constellations: Constellations
) =>
  members.reduce(
    (sum, k) => sum + Math.max(0, (written[k] ?? 0) - (constellations[k] ?? 0)),
    0
  )

const KINDS = ['written', 'template', 'library'] as const
const byKind = (a: MainRotation, b: MainRotation) =>
  KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)

/** The open team's written rotation, for its own members: used as it is */
function writtenRotation({
  database,
  openTeamId,
  members,
}: RotationArgs): ChosenRotation | undefined {
  const open = openRotation(database, openTeamId)
  if (!open || !sameMembers(open.members, members)) return undefined
  return { text: open.text, opener: open.opener, kind: 'written' }
}

/**
 * The rotation made for exactly these members and main: the open team's written one, else a
 * template, else the library's. A library one written at other constellations, higher or lower, must
 * play clean at theirs; a template only when written at higher ones.
 */
export function* readyRotation(
  args: RotationArgs,
  rotations = rotationsOfMain(args)
): Choice {
  const written = writtenRotation(args)
  if (written) return written
  const { members, constellations, check = playProblems } = args
  const names = namesOf(members, args.names)
  const exact = rotations
    .filter((r) => r.kind !== 'written' && sameMembers(r.members, members))
    .map((r) => ({
      r,
      above: constellationsAbove(r.constellations, members, constellations),
    }))
    .sort(
      (a, b) =>
        byKind(a.r, b.r) || a.above - b.above || (b.r.dps ?? 0) - (a.r.dps ?? 0)
    )
  for (const { r, above } of exact) {
    let seconds = r.seconds
    const differs = members.some(
      (k) => (r.constellations[k] ?? 0) !== (constellations[k] ?? 0)
    )
    if (above || (r.kind === 'library' && differs)) {
      const played = check({
        members: [...members],
        text: r.text,
        opener: r.opener,
        checked: { constellations },
      })
      yield
      if (played.problems.length) continue
      seconds = played.seconds
    }
    return {
      text: templateText(r.text, names),
      opener: r.opener ? templateText(r.opener, names) : '',
      kind: r.kind,
      source: r.source,
      seconds,
      ...(above && {
        writtenAt: Object.fromEntries(
          members.flatMap((k) => {
            const c = r.constellations[k] ?? 0
            return c > (constellations[k] ?? 0) ? [[k, c]] : []
          })
        ),
      }),
    }
  }
  return undefined
}

/**
 * Whether a rotation needs a member swapped out: its conditions (".xingqiu.burst.ready", ".airborne"),
 * or a plunge from a jump ("J HP"): Xianyun gives it, and the simulator plays it all the same (Xiao
 * has his own, but other teams to adapt from)
 */
const needsGone = (
  text: string,
  gone: readonly CharacterKey[],
  members: readonly CharacterKey[]
) =>
  (gone.includes('Xianyun') && /\bJ\s+[HL]?P\b/.test(text)) ||
  [...text.matchAll(/\.([a-z_][\w.%-]*)/gi)].some(([, field]) =>
    gcsimFieldLost(field!.split('.'), gone, members)
  )

/**
 * The nearest team's rotation with the same main, each companion it lacks playing its usual support
 * part in the place of one of its own; it must play clean, everyone in it, or the next is tried. At
 * equal distance: those much longer than the shortest last, then by kind, constellations above, DPS
 */
export function* adaptedRotation(
  args: RotationArgs,
  rotations = rotationsOfMain(args)
): Choice {
  const { main, members, constellations, library, check = playProblems } = args
  const donors = rotations
    .map((r) => {
      const kept = r.members.filter((k) => members.includes(k))
      return {
        r,
        swaps: members.length - kept.length,
        above: constellationsAbove(r.constellations, kept, constellations),
      }
    })
    .filter(({ r, swaps }) => swaps && r.members.length === members.length)
  // (the open team's has no time: neither the shortest nor long)
  const shortest: Record<number, number> = {}
  for (const { r, swaps } of donors)
    if (r.seconds)
      shortest[swaps] = Math.min(shortest[swaps] ?? r.seconds, r.seconds)
  const long = ({ r, swaps }: (typeof donors)[number]) =>
    Number((r.seconds ?? 0) > LONG_DONOR * (shortest[swaps] ?? 0) + 1e-9)
  donors.sort(
    (a, b) =>
      a.swaps - b.swaps ||
      long(a) - long(b) ||
      byKind(a.r, b.r) ||
      a.above - b.above ||
      (b.r.dps ?? 0) - (a.r.dps ?? 0)
  )
  for (const { r } of donors.slice(0, MAX_DONORS)) {
    const from = keyNames(r.members)
    const swaps = swapsForCombo(r.members, members, main)
    const text = swapRotationMembers(
      r.text,
      from,
      swaps.map((s) => ({
        from: s.from,
        name: s.to,
        part: companionPart(library, s.to),
      }))
    )
    // (an opener's setup is only left out, as in a KQM version)
    const opener = r.opener?.trim()
      ? swapRotationMembers(
          r.opener,
          from,
          swaps.map((s) => ({ from: s.from, name: s.to }))
        )
      : ''
    const gone = swaps.map((s) => s.from)
    if (!text.trim() || needsGone(`${text} ${opener}`, gone, members)) continue
    const played = check({
      members: [...members],
      text,
      opener,
      checked: { constellations },
    })
    yield
    if (played.problems.length || members.some((k) => !played.fieldFrames[k]))
      continue
    const names = namesOf(members, args.names)
    return {
      text: templateText(text, names),
      opener: opener && templateText(opener, names),
      kind: 'adapted',
      source: {
        name: namesOf(r.members, args.names)
          .map((n) => n.name)
          .join(' | '),
      },
      adaptedFrom: [...r.members],
      seconds: played.seconds,
    }
  }
  return undefined
}

const chosen = (choice: Choice) => {
  for (;;) {
    const step = choice.next()
    if (step.done) return step.value
  }
}

/** A candidate team's rotation: written, made for this team, or adapted; undefined when none can be played */
export const rotationFor = (args: RotationArgs): ChosenRotation | undefined => {
  const rotations = rotationsOfMain(args)
  return (
    chosen(readyRotation(args, rotations)) ??
    chosen(adaptedRotation(args, rotations))
  )
}
