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

/** The conditionals a conditional section defines: its path, or its states' paths */
function definedPaths(section: DocumentSection): string[] {
  if (!isConditional(section)) return []
  if ('path' in section && section.path) return [section.path.join('.')]
  if (typeof section.states === 'function') return []
  return Object.values(
    section.states as Record<string, { path?: readonly string[] }>
  ).flatMap((state) => (state.path ? [state.path.join('.')] : []))
}

// (a quest or unlock switch, which gates a buff rather than being one)
const isUnlock = (key: string) => !!key.split('.')[1]?.startsWith('lock')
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
    if (!canShow || isConditional(section) || !('fields' in section)) return []
    let owners = sectionOwners.get(section)
    if (!owners) {
      owners = ownersOf(sections, index, canShow)
      sectionOwners.set(section, owners)
    }
    if (!owners.has(key)) return []
    return section.fields.map((field) => ({
      ...field,
      canShow: (data: UIData) =>
        !!data.get(canShow).value && (field.canShow?.(data) ?? true),
    }))
  })
}
