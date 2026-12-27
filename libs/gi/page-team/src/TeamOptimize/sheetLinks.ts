import type {
  DocumentConditional,
  DocumentSection,
  IFieldDisplay,
} from '@genshin-optimizer/gi/sheets'
import type { UIData } from '@genshin-optimizer/gi/uidata'

export function isConditional(
  section: DocumentSection
): section is DocumentConditional {
  return 'states' in section && !!section.states
}

/** A sheet section, and the character's talent it is in */
export interface SheetSectionAt {
  section: DocumentSection
  talent?: string
}

/** The conditionals a node reads, by their paths joined with dots */
function readConditionals(
  node: unknown,
  found = new Set<string>(),
  seen = new Set<object>()
) {
  if (!node || typeof node !== 'object' || seen.has(node)) return found
  seen.add(node)
  const n = node as {
    operation?: string
    path?: readonly string[]
    operands?: readonly unknown[]
    table?: Record<string, unknown>
  }
  if (n.operation === 'read' && n.path?.[0] === 'conditional')
    found.add(n.path.slice(1).join('.'))
  for (const operand of n.operands ?? []) readConditionals(operand, found, seen)
  for (const value of Object.values(n.table ?? {}))
    readConditionals(value, found, seen)
  return found
}

const readBy = new WeakMap<object, ReadonlySet<string>>()
/** `readConditionals` of a formula, kept with it */
export function conditionalsRead(node: object): ReadonlySet<string> {
  let read = readBy.get(node)
  if (!read) readBy.set(node, (read = readConditionals(node)))
  return read
}

/** The conditionals a conditional section defines: its path, or its states' paths */
export function definedPaths(section: DocumentSection): string[] {
  if (!isConditional(section)) return []
  if ('path' in section && section.path) return [section.path.join('.')]
  if (typeof section.states === 'function') return []
  return Object.values(
    section.states as Record<string, { path?: readonly string[] }>
  ).flatMap((state) => (state.path ? [state.path.join('.')] : []))
}

const UNLOCKS = new Set([
  'lockEnlightened',
  'lockHomework',
  'lockRevelation',
  'lockedPassive',
])
/** A quest or unlock switch, which gates a buff rather than being one */
export const isUnlock = (key: string) => UNLOCKS.has(key.split('.')[1])
const sectionOwners = new WeakMap<object, Set<string>>()

/**
 * The conditionals the section at `index` belongs under: the one its condition reads; of several,
 * the one that is no unlock switch, else the nearest before it in its talent (sheets put what
 * comes with a conditional right after it)
 */
function ownersOf(
  sections: readonly SheetSectionAt[],
  index: number,
  canShow: object
): Set<string> {
  const reads = readConditionals(canShow)
  if (reads.size <= 1) return reads
  const buffs = [...reads].filter((key) => !isUnlock(key))
  if (buffs.length === 1) return new Set(buffs)
  const candidates = new Set(buffs.length ? buffs : reads)
  const { talent } = sections[index]
  for (let j = index - 1; j >= 0 && sections[j].talent === talent; j--) {
    const defined = definedPaths(sections[j].section).filter((key) =>
      candidates.has(key)
    )
    if (defined.length) return new Set(defined)
  }
  return new Set()
}

/** The conditionals the section at `index` comes with (none: it needs none) */
function conditionalsOf(sections: readonly SheetSectionAt[], index: number) {
  const { section } = sections[index]
  const { canShow } = section
  if (!canShow || isConditional(section)) return undefined
  let owners = sectionOwners.get(section)
  if (!owners) {
    owners = ownersOf(sections, index, canShow)
    sectionOwners.set(section, owners)
  }
  return owners
}

/** Whether the section at `index` is listed under a buff's conditional (`linkedFields`) */
export const isLinked = (sections: readonly SheetSectionAt[], index: number) =>
  [...(conditionalsOf(sections, index) ?? [])].some((key) => !isUnlock(key))

/**
 * The fields of the sections a sheet shows only with the conditional at `path` (what comes with
 * it, such as a constellation's addition to a passive's stacks), each shown when its section is:
 * Team settings lists them under the conditional
 */
export function linkedFields(
  sections: readonly SheetSectionAt[],
  path: readonly string[]
): IFieldDisplay[] {
  const key = path.join('.')
  return sections.flatMap(({ section }, index) => {
    const canShow = section.canShow
    if (!canShow || !('fields' in section)) return []
    if (!conditionalsOf(sections, index)?.has(key)) return []
    return section.fields.map((field) => ({
      ...field,
      canShow: (data: UIData) =>
        !!data.get(canShow).value && (field.canShow?.(data) ?? true),
    }))
  })
}

/**
 * Whether the whole team gets something by the conditional at `path` that the sheet shows apart
 * from it, and shows now (Frostglow is the Traveler's own until its C6)
 */
export const givesTeam = (
  sections: readonly SheetSectionAt[],
  path: readonly string[],
  data: UIData
) =>
  sections.some(
    ({ section }) =>
      section.teamBuff &&
      !isConditional(section) &&
      'fields' in section &&
      (!section.canShow || !!data.get(section.canShow).value) &&
      section.fields.some(
        (field) =>
          'node' in field &&
          typeof field.node !== 'function' &&
          conditionalsRead(field.node).has(path.join('.'))
      )
  )
