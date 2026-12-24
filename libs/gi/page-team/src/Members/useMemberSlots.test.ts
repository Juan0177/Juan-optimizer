import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import {
  act,
  cleanup,
  fireEvent,
  renderHook,
  screen,
} from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { InApp } from '../tests/openTeam'
import { testTeam } from '../tests/testTeam'
import { useMemberSlots } from './useMemberSlots'

afterEach(cleanup)

type Slots = ReturnType<typeof useMemberSlots>

/** A team of `members`, whose places are changed with `change` */
function places(...members: CharacterKey[]) {
  const { database, teamId } = testTeam(members.map((key) => ({ key })))
  const { result } = renderHook(() => useMemberSlots(teamId), {
    wrapper: ({ children }) => createElement(InApp, { database, children }),
  })
  return {
    database,
    teamId,
    change: (how: (slots: Slots) => void) => act(() => how(result.current)),
    team: () => teamOptMembers(database, teamId).map((m) => m.characterKey),
  }
}
const undo = () => fireEvent.click(screen.getByText('Undo'))

describe('the places of a team', () => {
  it('take a new character, with a weapon of its own', () => {
    const { database, change, team } = places('HuTao', 'Sucrose')
    change((slots) => slots.put('Yelan', 2))
    expect(team()).toEqual(['HuTao', 'Sucrose', 'Yelan'])
    expect(database.chars.get('Yelan')!.equippedWeapon).toBeTruthy()
    // (nobody left: nothing to undo)
    expect(screen.queryByText('Undo')).toBeNull()
  })

  it('swap when the character chosen is in another one', () => {
    const { change, team } = places('HuTao', 'Sucrose', 'Bennett')
    change((slots) => slots.put('Bennett', 0))
    expect(team()).toEqual(['Bennett', 'Sucrose', 'HuTao'])
    change((slots) => slots.swap(0, 1))
    expect(team()).toEqual(['Sucrose', 'Bennett', 'HuTao'])
  })

  it('make no difference to the damage of attacks entered by hand', () => {
    const { database, teamId, change, team } = places('HuTao', 'Bennett')
    const [, bennett] = teamOptMembers(database, teamId)
    // (more ATK for the member on the field)
    database.teamChars.set(bennett.teamCharId, {
      conditional: { Bennett: { activeInArea: 'activeInArea' } },
    })
    database.teams.set(teamId, {
      teamOpt: {
        ...initTeamOpt(),
        attacks: {
          HuTao: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
        },
      },
    })
    const damage = (settings = database.teams.get(teamId)!.teamOpt!) =>
      evaluateTeamRotation(
        database,
        teamId,
        'F',
        teamOptCurrentSettings(database, teamId, settings)
      )!.total
    const before = damage()
    change((slots) => slots.swap(0, 1))
    expect(team()).toEqual(['Bennett', 'HuTao'])
    expect(damage()).toBe(before)
    const { onField: _onField, ...asPlaced } =
      database.teams.get(teamId)!.teamOpt!
    expect(damage(asPlaced)).toBeLessThan(before * 0.9)
    change((slots) => slots.putAll(['HuTao', 'Bennett', 'Yelan']))
    expect(database.teams.get(teamId)!.teamOpt!.onField).toBeUndefined()
    expect(damage()).toBeGreaterThanOrEqual(before)
  })

  it('get their member back from the toast once it was replaced', () => {
    const { change, team } = places('HuTao', 'Sucrose')
    change((slots) => slots.put('Yelan', 1))
    expect(team()).toEqual(['HuTao', 'Yelan'])
    undo()
    expect(team()).toEqual(['HuTao', 'Sucrose'])
  })

  it.each<[string, (CharacterKey | '')[], CharacterKey[]]>([
    ['others', ['Yelan', 'Furina'], ['Yelan', 'Furina']],
    [
      'the same in another order',
      ['Bennett', 'HuTao', 'Sucrose'],
      ['Bennett', 'HuTao', 'Sucrose'],
    ],
    ['some of them, moved up', ['Bennett', '', 'Yelan'], ['Bennett', 'Yelan']],
    ['one', ['', 'Sucrose'], ['Sucrose']],
  ])('are filled at once with %s', (_, chosen, now) => {
    const { change, team } = places('HuTao', 'Sucrose', 'Bennett')
    change((slots) => slots.putAll(chosen))
    expect(team()).toEqual(now)
    if (now.length < 3) {
      undo()
      expect(team()).toEqual(['HuTao', 'Sucrose', 'Bennett'])
    }
  })
})
