import { evalIfFunc } from '@genshin-optimizer/common/util'
import { reactionEnablers } from '@genshin-optimizer/engine/sim'
import type { BuffRef } from '@genshin-optimizer/engine/team'
import { buffRefKey, partySwitch } from '@genshin-optimizer/engine/team'
import { artifactAsset, weaponAsset } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  CharacterKey,
  ElementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import type {
  CharacterSheet,
  IFieldDisplay,
  IResonance,
} from '@genshin-optimizer/gi/sheets'
import {
  getMoonsignSheet,
  hexereiSheet,
  reactionConditionals,
} from '@genshin-optimizer/gi/sheets'
import type { BuffOption, TeamData } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { input, tally } from '@genshin-optimizer/gi/wr'
import type { ReactNode } from 'react'
import {
  conditionalsRead,
  definedPaths,
  isConditional,
  isLinked,
  isUnlock,
  linkedFields,
} from '../TeamOptimize/sheetLinks'
import type { SheetSection } from './sections'
import {
  kitSections,
  resonanceSections,
  setSections,
  sheetSections,
  weaponSections,
} from './sections'

/** An effect of the team's: one with states of its own, or one of its line-up that is always on */
export interface BuffEntry {
  key: string
  owner: BuffRef['owner']
  /** Its switch (none: always on) */
  ref?: BuffRef
  /** What it is from: a talent, a weapon or set by its key, a resonance by its element */
  talent?: string
  item?: WeaponKey | ArtifactSetKey
  element?: ElementKey
  title?: ReactNode
  description?: ReactNode
  img?: string
  icon?: ReactNode
  /** Its condition ("After using Elemental Skill") */
  label?: ReactNode
  states: BuffOption[]
  /** What it gives, by state (always on: '') */
  fields: Partial<Record<string, readonly IFieldDisplay[]>>
}

/** What a field's effect is made of (a sheet's copy of a formula keeps it), if it has one */
const nodeOf = (field: IFieldDisplay): object | undefined =>
  'node' in field && typeof field.node !== 'function'
    ? field.node.operands
    : undefined

const isShown = ({ section, inUse }: SheetSection, data: UIData) =>
  (!inUse || inUse.test(data)) &&
  (!section.canShow || !!data.get(section.canShow).value)

/** The effects the switches in `sections` have in their own states */
const ownFields = (sections: readonly SheetSection[], data: UIData) =>
  sections.flatMap((from) => {
    const { section } = from
    return isConditional(section) && isShown(from, data)
      ? Object.values(
          evalIfFunc(section.states, data) as Record<
            string,
            { fields: IFieldDisplay[] }
          >
        ).flatMap(({ fields }) => fields)
      : []
  })

/**
 * The bonuses `sections` show as always on that one of their switches gives, by that switch: the
 * only one their formula reads, and nothing without it (Frostglow's from a constellation)
 */
function givenBySwitch(sections: readonly SheetSection[], data: UIData) {
  const given = new Map<string, IFieldDisplay[]>()
  const shown = sections.map((from) => isShown(from, data))
  const switches = new Set(
    sections
      .flatMap(({ section }, i) => (shown[i] ? definedPaths(section) : []))
      .filter((key) => !isUnlock(key))
  )
  sections.forEach(({ section, talent }, i) => {
    if (!talent || !shown[i] || isConditional(section) || isLinked(sections, i))
      return
    if ('fields' in section)
      for (const field of section.fields) {
        if (!('node' in field) || typeof field.node === 'function') continue
        // (a stat's bonus, not a hit's damage)
        if (!KeyMap.getStr(field.node.info?.path)) continue
        const by = [...conditionalsRead(field.node)].filter((key) =>
          switches.has(key)
        )
        const [member, cond] = by[0]?.split('.') ?? []
        if (by.length !== 1) continue
        const without = data.withoutCharacterCondition(
          member as CharacterKey,
          cond
        )
        if (without.get(field.node).value) continue
        given.set(by[0], [...(given.get(by[0]) ?? []), field])
      }
  })
  return given
}

/** What an entry says it is from, by its section */
const sourceOf = (
  { section, talent, resonance }: SheetSection,
  data: UIData
) => ({
  talent,
  element: resonance?.element,
  title: section.header?.title ?? resonance?.name,
  description: evalIfFunc(section.header?.description, data) ?? resonance?.desc,
  icon: evalIfFunc(section.header?.icon, data) ?? resonance?.icon,
})

/** The effects with states in `sections`, as `data` has them: each switch once */
function switchesOf(
  owner: BuffRef['owner'],
  sections: readonly SheetSection[],
  data: UIData,
  item?: WeaponKey | ArtifactSetKey,
  img?: (section: SheetSection) => string | undefined
): BuffEntry[] {
  const entries: BuffEntry[] = []
  const own = new Set(ownFields(sections, data).map(nodeOf))
  const given = givenBySwitch(sections, data)
  for (const from of sections) {
    const { section } = from
    if (!isConditional(section) || !isShown(from, data)) continue
    const states = Object.entries(
      evalIfFunc(section.states, data) as Record<
        string,
        { name?: ReactNode; path?: string[]; fields: IFieldDisplay[] }
      >
    )
    const add = (
      path: readonly string[],
      label: ReactNode,
      options: typeof states
    ) => {
      if (isUnlock(path.join('.'))) return
      const ref: BuffRef = { owner, path: [...path] }
      // (not what another switch has itself: Mitya's Core and Beacons)
      const linked = [
        ...linkedFields(sections, path),
        ...(given.get(path.join('.')) ?? []),
      ].filter((field) => {
        const node = nodeOf(field)
        return !node || !own.has(node)
      })
      const key = buffRefKey(ref)
      const fields = Object.fromEntries(
        options.map(([value, { fields }]) => [value, [...fields, ...linked]])
      )
      // (several of the sheet's sections can have it: Sucrose's absorbed element)
      const same = entries.find((e) => e.key === key)
      if (same) {
        for (const [value, more] of Object.entries(fields))
          same.fields[value] = [
            ...new Set([...(same.fields[value] ?? []), ...more]),
          ]
        return
      }
      entries.push({
        ...sourceOf(from, data),
        owner,
        item,
        img: img?.(from),
        key,
        ref,
        label,
        states: options.map(([value, { name }]) => ({ value, name })),
        fields,
      })
    }
    if ('path' in section && section.path)
      add(section.path, section.name, states)
    else
      for (const state of states)
        if (state[1].path) add(state[1].path, state[1].name, [state])
  }
  return entries
}

/** What the team's `sections` give without a switch */
const alwaysOn = (
  sections: readonly SheetSection[],
  data: UIData
): BuffEntry[] =>
  sections.flatMap((from, index) => {
    const { section } = from
    return 'fields' in section &&
      section.teamBuff &&
      isShown(from, data) &&
      !isLinked(sections, index)
      ? [
          {
            ...sourceOf(from, data),
            owner: 'team' as const,
            key: `team:${index}`,
            states: [],
            fields: { '': section.fields },
          },
        ]
      : []
  })

function memberEntries(
  characterKey: CharacterKey,
  bundle: NonNullable<TeamData[CharacterKey]>
): BuffEntry[] {
  const data = bundle.target
  const sheet = bundle.characterSheet as CharacterSheet
  const weaponKey = data.get(input.weapon.key).value as WeaponKey | undefined
  return [
    ...switchesOf(
      characterKey,
      kitSections(characterKey, sheet),
      data,
      undefined,
      ({ talent }) =>
        talent
          ? sheet.getTalentOfKey(talent as keyof CharacterSheet['talent'])?.img
          : undefined
    ),
    ...(weaponKey
      ? switchesOf(
          characterKey,
          weaponSections(weaponKey),
          data,
          weaponKey,
          () => weaponAsset(weaponKey, data.get(input.weapon.asc).value >= 2)
        )
      : []),
    ...allArtifactSetKeys.flatMap((setKey: ArtifactSetKey) =>
      data.get(input.artSet[setKey]).value
        ? switchesOf(characterKey, setSections(setKey), data, setKey, () =>
            artifactAsset(setKey, 'flower')
          )
        : []
    ),
  ]
}

/** The reactions' switches (the Polestar Field's for a team that can have one) */
function reactionSections(members: readonly CharacterKey[]) {
  const polestar = members.some((k) =>
    reactionEnablers.stellarConduct.includes(k)
  )
  return sheetSections(
    reactionConditionals.filter(
      (c) => polestar || !('path' in c) || c.path[1] === 'superconduct'
    )
  )
}

/** The team's own: its resonance, Moonsign, Hexerei and reactions */
function teamEntries(teamData: TeamData): BuffEntry[] {
  const data = Object.values(teamData)[0]?.target
  if (!data) return []
  const of = (resonance: IResonance) =>
    sheetSections(resonance.sections, {
      resonance,
      inUse: { reason: 'hidden', test: resonance.canShow },
    })
  const moonsignFrom = data.get(input.nonStacking.moonsignascend).value as
    | CharacterKey
    | undefined
  const moonsign = getMoonsignSheet(
    moonsignFrom && teamData[moonsignFrom]?.target
  )
  // (Ascendant Gleam has what Nascent Gleam gives)
  const level = Math.min(data.get(tally.moonsign).value, 2)
  const lineup = [
    ...resonanceSections(),
    ...of({ ...moonsign, sections: moonsign.sections.slice(level - 1, level) }),
    ...of(hexereiSheet),
  ]
  return [
    ...switchesOf('team', lineup, data),
    ...alwaysOn(lineup, data),
    ...(data.get(tally.cryo).value && data.get(tally.electro).value
      ? switchesOf(
          'team',
          reactionSections(Object.keys(teamData) as CharacterKey[]),
          data
        )
      : []),
  ]
}

/** The effects one of the team has, or the team itself */
export interface BuffGroup {
  owner: BuffRef['owner']
  entries: BuffEntry[]
}

/** A switch the whole party has through any member's copy of it, as the team's own */
function partyEntry(copy: BuffEntry): BuffEntry {
  const says = Object.values(copy.fields)[0]?.find((field) => 'text' in field)
  return {
    ...copy,
    talent: undefined,
    title: copy.label,
    label: undefined,
    description: says && 'text' in says ? says.text : undefined,
  }
}

/** Every effect of the team, by whose it is */
export function buffEntries(teamData: TeamData): BuffGroup[] {
  const party = new Map<string, BuffEntry>()
  const groups: BuffGroup[] = (Object.keys(teamData) as CharacterKey[]).map(
    (owner) => ({
      owner,
      entries: memberEntries(owner, teamData[owner]!).filter((entry) => {
        const name = entry.ref && partySwitch(entry.ref)
        if (name && !party.has(name)) party.set(name, partyEntry(entry))
        return !name
      }),
    })
  )
  return [
    ...groups,
    {
      owner: 'team' as const,
      entries: [...teamEntries(teamData), ...party.values()],
    },
  ].filter(({ entries }) => entries.length)
}
