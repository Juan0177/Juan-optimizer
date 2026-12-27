/** What the members of a team and its line-up can give it, each switch once */
import { evalIfFunc } from '@genshin-optimizer/common/util'
import { memberPage, setMemberPageState } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import type { CharacterSheet } from '@genshin-optimizer/gi/sheets'
import type { ReactNode } from 'react'
import { isValidElement } from 'react'
import { describe, expect, it } from 'vitest'
import { isConditional } from '../TeamOptimize/sheetLinks'
import type { TestMember } from '../tests/testTeam'
import { testTeam } from '../tests/testTeam'
import { effectsOf } from './BuffRow'
import { buffEntries } from './entries'
import { kitSections } from './sections'

/** The team's effects with every switch on but those named in `off`, and what each says it gives */
function rowsOf(members: TestMember[], off = '') {
  const { database, teamId, dataFor } = testTeam(members)
  const [{ key: viewer }] = members
  for (const { entries } of buffEntries(dataFor(viewer)))
    for (const { ref, states } of entries)
      if (ref && ref.path.join('.') !== off)
        setMemberPageState(
          database,
          teamId,
          viewer,
          ref,
          states[states.length - 1].value
        )
  const teamData = dataFor(viewer)
  const page = memberPage(database, teamId, viewer)!
  const rows = buffEntries(teamData).flatMap(({ owner, entries }) =>
    entries.map((entry) => ({
      owner,
      entry,
      name: entry.ref?.path.join('.') ?? entry.talent ?? entry.element,
      says: effectsOf(
        entry,
        entry.ref ? page.stateOf(entry.ref).value : '',
        teamData[owner === 'team' ? viewer : owner]!.target
      ).map(
        ({ value, stat, struck }) =>
          `${value} ${stat}${struck ? ' struck' : ''}`
      ),
    }))
  )
  return {
    rows,
    names: rows.map(({ owner, name }) => `${owner} ${name}`),
    says: (owner: CharacterKey | 'team', name: string) =>
      rows.find((r) => r.owner === owner && r.name === name)?.says,
  }
}

/** The text of a sheet's a name is, by its key */
const textKey = (name: ReactNode) =>
  isValidElement<{ key18?: string }>(name) ? name.props.key18 : undefined

const vaporize: TestMember[] = [
  { key: 'HuTao', weapon: 'StaffOfHoma' },
  { key: 'Sucrose' },
  { key: 'Bennett', set: 'NoblesseOblige', constellation: 6 },
  { key: 'Xingqiu', set: 'NoblesseOblige', constellation: 6 },
]

describe('the effects of a team', () => {
  it('are its members’ kits, weapons and sets, then the line-up’s own', () => {
    const { rows, names } = rowsOf(vaporize)
    expect(names).toContain('HuTao StaffOfHoma.RecklessCinnabar')
    expect(names).toContain('Bennett Bennett.activeInArea')
    expect(names).toContain('Xingqiu NoblesseOblige.set4')
    expect(rows.at(-1)!.owner).toBe('team')
    // (nothing of a weapon nobody holds)
    expect(names.some((name) => name.includes('Mistsplitter'))).toBe(false)
  })

  it('has one row for a switch, though its sheet has it in several places', () => {
    const { rows } = rowsOf(vaporize)
    const keys = rows.map(({ entry }) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('has a bonus that needs a switch in the switch’s row', () => {
    const { rows, says } = rowsOf(vaporize)
    // (his C6, in its own place on his sheet)
    expect(says('Bennett', 'Bennett.activeInArea')).toContain('15% pyro_dmg_')
    expect(
      rows.filter((r) => r.owner === 'Bennett' && r.name === 'constellation6')
    ).toEqual([])
    // (Sucrose's A4, which her sheet also has as a target of its own)
    expect(
      rows.filter((r) => r.owner === 'Sucrose' && r.entry.talent === 'passive2')
    ).toHaveLength(1)
  })

  it('strikes through the second of two that do not stack', () => {
    const { says } = rowsOf(vaporize)
    expect(says('Bennett', 'NoblesseOblige.set4')).toEqual(['20% atk_'])
    expect(says('Xingqiu', 'NoblesseOblige.set4')).toEqual(['20% atk_ struck'])
  })

  it('has one row, the team’s, for a switch the whole party shares', () => {
    const { names } = rowsOf([
      { key: 'Xiao' },
      { key: 'Xianyun' },
      { key: 'Pingmo' },
    ])
    expect(names.filter((n) => n.endsWith('.grandAccord'))).toEqual([
      'team Xiao.grandAccord',
    ])
  })

  it('says the Moonsign’s bonus where its switch is, and only while it is on', () => {
    const members: TestMember[] = [
      { key: 'Flins' },
      { key: 'Ineffa' },
      { key: 'Bennett' },
    ]
    const name = 'Bennett.moonsignAfterSkillBurst'
    const lunar = (says?: string[]) =>
      says?.some((effect) => effect.endsWith(' lunarcharged_dmg_'))
    expect(lunar(rowsOf(members).says('Bennett', name))).toBe(true)
    expect(lunar(rowsOf(members, name).says('Bennett', name))).toBe(false)
  })

  it('says what a count between two of the sheet’s gives', () => {
    const { database, teamId, dataFor } = testTeam([
      { key: 'Furina' },
      { key: 'Bennett' },
    ])
    const ref = { owner: 'Furina' as const, path: ['Furina', 'burstFanfare'] }
    const says = (value: string) => {
      setMemberPageState(database, teamId, 'Furina', ref, value)
      const data = dataFor('Furina')
      const entry = buffEntries(data)
        .flatMap(({ entries }) => entries)
        .find(({ ref }) => ref?.path[1] === 'burstFanfare')!
      return effectsOf(entry, value, data.Furina!.target).map(
        ({ value, stat }) => `${value} ${stat}`
      )
    }
    // (0.23% DMG and 0.09% healing for each point, at talent 9)
    expect(says('100')).toEqual(['23% all_dmg_', '9% incHeal_'])
    expect(says('163')).toEqual(['37.5% all_dmg_', '14.7% incHeal_'])
  })

  it('names the Moonsign level the team has reached', () => {
    const levels = (...keys: CharacterKey[]) =>
      rowsOf(keys.map((key) => ({ key })))
        .rows.filter(({ owner }) => owner === 'team')
        .map(({ entry: { title } }) => textKey(title))
        .filter((key) => key?.startsWith('Moonsign.'))
    expect(levels('Bennett', 'Fischl')).toEqual([])
    expect(levels('Flins', 'Bennett')).toEqual(['Moonsign.nascentGleam.name'])
    expect(levels('Flins', 'Ineffa', 'Bennett')).toEqual([
      'Moonsign.ascendantGleam.name',
    ])
  })

  it('has the Polestar Field’s switches for a team that can have one', () => {
    const switches = (...keys: CharacterKey[]) =>
      rowsOf(keys.map((key) => ({ key })))
        .rows.filter(({ owner }) => owner === 'team')
        .map(({ entry }) => entry.ref?.path[1])
        .filter((name) => name && !/resonance/i.test(name))
    expect(switches('KamisatoAyaka', 'Fischl')).toEqual(['superconduct'])
    expect(switches('Sandrone', 'Fischl')).toEqual([
      'superconduct',
      'oppInsidePole',
      'polestarStacks',
    ])
  })

  it('has what an unlocked passive gives, not the unlock', () => {
    const listed = (key: CharacterKey, unlock: string, mate: CharacterKey) => {
      const { database, teamId, dataFor } = testTeam([{ key }, { key: mate }])
      setMemberPageState(
        database,
        teamId,
        key,
        { owner: key, path: [key, unlock] },
        'on'
      )
      return buffEntries(dataFor(key)).flatMap(({ entries }) =>
        entries.flatMap(({ owner, ref }) =>
          owner === key && ref?.path[1].startsWith('lock') ? [ref.path[1]] : []
        )
      )
    }
    expect(listed('Wriothesley', 'lockRevelation', 'Sandrone')).toEqual([
      'lockStellarRadianceSc',
    ])
    expect(listed('Klee', 'lockHomework', 'Durin')).toEqual(['lockBadge'])
  })
})

describe('the Polestar Field set by hand', () => {
  it('has each character in it whose sheet can say so, and changes no other', () => {
    const field = [
      {
        owner: 'team' as const,
        path: ['reaction', 'oppInsidePole'],
        value: 'on',
      },
    ]
    const wrong: Record<string, unknown> = {}
    let inside = 0
    for (const key of allCharacterKeys) {
      const { database, teamId, dataFor } = testTeam([{ key }])
      const { target, characterSheet } = dataFor(key)[key]!
      const bySheet = kitSections(
        key,
        characterSheet as CharacterSheet
      ).flatMap(({ section }) => {
        if (!isConditional(section)) return []
        const states = evalIfFunc(section.states, target) as Record<
          string,
          { name?: ReactNode; path?: string[] }
        >
        const all = 'path' in section && section.path
        return Object.entries(states).flatMap(([value, { name, path }]) =>
          [name, all ? section.name : undefined].some(
            (text) => textKey(text) === 'elementalReaction.polestar.inside'
          )
            ? [`${(all || path!).join('.')}=${value}`]
            : []
        )
      })
      const states = (byHand: typeof field | []) =>
        Object.entries(
          memberPage(database, teamId, key, byHand)!.conditionals[key] ?? {}
        ).flatMap(([item, conds]) =>
          Object.entries(conds).map(([cond, v]) => `${item}.${cond}=${v}`)
        )
      const before = new Set(states([]))
      const byRule = states(field).filter((state) => !before.has(state))
      inside += byRule.length
      if ([...new Set(bySheet)].join() !== byRule.join())
        wrong[key] = { bySheet, byRule }
    }
    expect(wrong).toEqual({})
    expect(inside).toBeGreaterThan(12)
  })
})
