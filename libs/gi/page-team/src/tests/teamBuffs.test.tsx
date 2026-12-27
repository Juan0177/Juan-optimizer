// @vitest-environment jsdom
/** The team's buffs set by hand for a member's own pages: what follows them, and what does not */
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import { memberPage, setBuffsByHand } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { teamRotationTargets } from '@genshin-optimizer/gi/db'
import { act, fireEvent, waitFor } from '@testing-library/react'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'
import { click, control, dialog, panel, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
// (whole pages: slow on a busy machine)
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const errors: string[] = []
beforeEach(() => {
  // (what each is worth is worked out on the page: no worker answers here)
  vi.stubGlobal('Worker', undefined)
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    const text = args.map(String).join(' ')
    // (jsdom knows no container queries)
    if (!text.includes('Could not parse CSS stylesheet')) errors.push(text)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(errors).toEqual([])
})

const slow = { timeout: 30_000 }
const FIELD = /inside the ability's field/

const optimizeFor = (
  { database, teamId }: { database: ArtCharDatabase; teamId: string },
  key: CharacterKey,
  optimizationTarget: readonly string[]
) => {
  const { optConfigId } = database.teams
    .get(teamId)!
    .loadoutData.flatMap(
      (datum) => database.teamChars.get(datum?.teamCharId) ?? []
    )
    .find((teamChar) => teamChar.key === key)!
  database.optConfigs.set(optConfigId, {
    optimizationTarget: [...optimizationTarget],
  })
}

/** Sucrose after Bennett, most of her hits inside his field */
function played(optimizationTarget: readonly string[]) {
  const team = replayTeam(
    ['Bennett', 'Sucrose'],
    'Bennett Q E N1 -> Sucrose E N4'
  )
  const { database, teamId } = team
  for (const [location, key] of [
    ['Bennett', 'SkywardBlade'],
    ['Sucrose', 'SacrificialFragments'],
  ] as const)
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location,
      lock: false,
    })
  team.apply()
  // (Automatic ER would play the rotation again while a page is open: its DPS is then another)
  team.setTeamOpt((teamOpt) => {
    teamOpt.energySource = 'manual'
  })
  optimizeFor(team, 'Sucrose', optimizationTarget)
  return {
    ...team,
    byHand: () => database.teams.get(teamId)!.buffsByHand,
    dps: () => {
      const { teamOpt } = database.teams.get(teamId)!
      return (
        evaluateTeamRotation(database, teamId, 'F', {
          arts: {},
          attacks: teamOpt!.attacks,
        })!.total / teamOpt!.rotationTime!
      )
    },
  }
}
const whole = (value: number) => Math.round(value).toLocaleString('en-US')
const card = () => panel('Team buffs')
/** The target's figure in the dialog, and its change by what is set by hand */
const target = () => {
  const bar = [...dialog().querySelectorAll('p')].find(
    (label) => text(label) === 'Target'
  )?.parentElement?.parentElement
  const figure = bar?.children[1]
  return figure && /^([\d,.]+)([+−][\d.]+%)?$/.exec(text(figure))?.slice(1)
}

describe('the team buffs of a character’s pages', () => {
  it.each([
    ['a hit', ['normal', '0']],
    ['its part of the rotation', teamRotationTargets.member],
    ['the team’s rotation', teamRotationTargets.team],
  ])('change %s, but not the team’s DPS', async (_, optimizationTarget) => {
    const team = played(optimizationTarget)
    const dps = team.dps()
    await openTeam(team, 'Sucrose/optimize')
    expect(text(card())).toBe('Team buffsEdit')
    click('Edit', card())
    await waitFor(() => expect(target()).toBeTruthy(), slow)
    const [automatic] = target()!
    // (what it is worth stands with it)
    await waitFor(
      () => expect(text(dialog())).toMatch(/\+\d+\.\d% for the target when on/),
      slow
    )
    click(FIELD, dialog())
    await waitFor(() => expect(target()?.[1]).toMatch(/^−\d/), slow)
    expect(target()![0]).not.toBe(automatic)
    expect(team.byHand()).toEqual({
      Sucrose: [
        { owner: 'Bennett', path: ['Bennett', 'activeInArea'], value: '' },
      ],
    })
    expect(team.dps()).toBe(dps)
    expect(text(card())).toContain('1 changed')
    click(FIELD, dialog())
    await waitFor(() => expect(target()).toEqual([automatic, undefined]), slow)
    expect(team.byHand()).toBeUndefined()
  })

  it('are plain switches in the team’s order, with those that change nothing', async () => {
    const team = testTeam([
      { key: 'Sucrose', weapon: 'SacrificialFragments' },
      { key: 'Bennett', weapon: 'SkywardBlade' },
    ])
    await openTeam(team, 'Bennett/optimize')
    click('Edit', card())
    await waitFor(() => expect(control(FIELD, dialog())).toBeTruthy(), slow)
    expect(text(dialog())).not.toMatch(/automatic|by hand/i)
    const nothing = 'No effect on the target'
    expect(text(dialog())).not.toContain(nothing)
    act(() => optimizeFor(team, 'Bennett', ['normal', '0']))
    await waitFor(() => expect(text(dialog())).toContain(nothing), slow)
    const cards = [...dialog().querySelectorAll('section')]
    expect(cards.map((card) => text(card.querySelector('h3')!))).toEqual([
      'Sucrose',
      'Bennett',
    ])
    // (her Elemental Mastery does nothing for a physical hit)
    expect(text(cards[0])).toContain(nothing)
    expect(cards[0].querySelector('input')).toBeTruthy()
    expect(control(FIELD, cards[1])).toBeTruthy()
  })

  it('go back all at once, and Undo sets them again', async () => {
    const team = played(['normal', '0'])
    await openTeam(team, 'Sucrose/optimize')
    click('Edit', card())
    await waitFor(() => expect(control(FIELD, dialog())).toBeTruthy(), slow)
    click(FIELD, dialog())
    await waitFor(() => expect(control('Reset all')).toBeTruthy(), slow)
    const set = team.byHand()
    click('Reset all')
    expect(team.byHand()).toBeUndefined()
    click('Undo')
    expect(team.byHand()).toEqual(set)
  })

  /** The page of a character once it has its DPS and what loads by itself */
  const settled = async () => {
    let last = ''
    await waitFor(
      () => {
        const before = last
        last = text()
        expect(last).toMatch(/\d+DPS/)
        expect(last).toBe(before)
      },
      { ...slow, interval: 400 }
    )
    return last
  }
  const rotationDps = (page: string) => /[\d,]+DPS/.exec(page)![0]
  const SOURCE = 'With the buffs most of Sucrose’s hits have in your rotation.'

  it('are set from its Overview, for the figures there and back', async () => {
    const team = played(['normal', '0'])
    await openTeam(team, 'Sucrose')
    const before = await settled()
    const stats = () => panel('Stats and damage')
    const attack = () => /ATK([\d,]+)/.exec(text(stats()))![1]
    const inField = attack()
    expect(text(stats())).toContain(`${SOURCE} Change buffs`)
    click('Change buffs', stats())
    await waitFor(() => expect(control(FIELD, dialog())).toBeTruthy(), slow)
    click(FIELD, dialog())
    await waitFor(() => expect(team.byHand()).toBeTruthy(), slow)
    click('Close', dialog())
    await waitFor(
      () => expect(text(stats())).toContain(`${SOURCE} 1 set by hand.`),
      slow
    )
    // (the rotation's own stays)
    expect(rotationDps(await settled())).toBe(rotationDps(before))
    expect(attack()).not.toBe(inField)
    const set = team.byHand()
    click('Reset', stats())
    expect(team.byHand()).toBeUndefined()
    await waitFor(
      () => expect(text(stats())).not.toContain('set by hand'),
      slow
    )
    await waitFor(() => expect(attack()).toBe(inField), slow)
    click('Undo')
    expect(team.byHand()).toEqual(set)
  })

  it('count on its Talents, and not in the team’s DPS', async () => {
    const team = played(['normal', '0'])
    const shown = async () => {
      const page = await openTeam(team, 'Sucrose/talent')
      const shown = await settled()
      page.unmount()
      return shown
    }
    const before = await shown()
    expect(before).toContain(SOURCE)
    team.database.teams.set(team.teamId, {
      buffsByHand: {
        Sucrose: [
          { owner: 'Bennett', path: ['Bennett', 'activeInArea'], value: '' },
        ],
      },
    })
    const after = await shown()
    expect(after).toContain(`${SOURCE} 1 set by hand.`)
    const hit = (page: string) => /1-Hit DMG([\d,.]+)/.exec(page)![1]
    expect(hit(after)).not.toBe(hit(before))
    expect(rotationDps(after)).toBe(rotationDps(before))
    await openTeam(team)
    await waitFor(
      () => expect(text()).toContain(`Team DPS${whole(team.dps())}`),
      slow
    )
  })

  it('have an effect of its own set, set on the Team tab, to change under Artifact sets', async () => {
    const team = testTeam([
      { key: 'Bennett', set: 'NoblesseOblige' },
      { key: 'HuTao' },
    ])
    const { database, teamId } = team
    const ref = {
      owner: 'Bennett' as const,
      path: ['NoblesseOblige', 'set4'],
    }
    const state = () => memberPage(database, teamId, 'Bennett')!.stateOf(ref)
    await openTeam(team, 'Bennett/optimize')
    const { value } = state()
    expect(value).toBe('on')
    expect(text(card())).toBe('Team buffsEdit')
    act(() =>
      setBuffsByHand(
        database,
        teamId,
        ['Bennett', 'HuTao'],
        [{ ref, value: '' }]
      )
    )
    await waitFor(() => expect(text(card())).toContain('1 changed'), slow)
    const sets = () => panel('Artifact sets')
    expect(text(sets())).toContain('1 by hand')
    click('Edit', sets())
    const effect = () =>
      control(
        /After using Elemental Burst/,
        [...dialog().querySelectorAll('[role="listitem"]')].find((row) =>
          text(row).includes('Noblesse Oblige')
        )
      )
    await waitFor(() => expect(effect()).toBeTruthy(), slow)
    expect(text(effect())).toContain('By hand')
    click('Reset 1 effect', dialog())
    expect(state()).toMatchObject({ value, byHand: false })
    click('Undo')
    expect(state()).toMatchObject({ value: '', byHand: true })
    await waitFor(() => expect(text(effect())).toContain('By hand'), slow)
    fireEvent.click(effect()!)
    expect(state()).toMatchObject({ value, byHand: false })
    // (the others' pages keep it, as the Team tab set it)
    expect(Object.keys(database.teams.get(teamId)!.buffsByHand!)).toEqual([
      'HuTao',
    ])
  })
})

describe('above the optimize bar', () => {
  const rows = [
    { key: 'HuTao' as const, weapon: 'StaffOfHoma' as const },
    { key: 'Bennett' as const },
  ]
  const opens = (teamId: string) =>
    [...document.querySelectorAll('a')].filter(
      (link) =>
        link.getAttribute('aria-label') === 'Open Team optimize' &&
        link.getAttribute('href') === `/teams/${teamId}/optimize`
    )

  it('Team optimize is recommended, with a rotation to write first', async () => {
    const team = testTeam(rows)
    await openTeam(team, 'HuTao/optimize')
    expect(text()).toContain('Write the team’s rotation there')
    expect(opens(team.teamId)).toHaveLength(1)
  })

  it('and for a team with a rotation as it is', async () => {
    const team = played(['normal', '0'])
    await openTeam(team, 'Sucrose/optimize')
    expect(text()).toContain('Team optimize gives better results')
    expect(text()).not.toContain('Write the team’s rotation there')
    expect(opens(team.teamId)).toHaveLength(1)
  })

  it('but not beside what a rotation target lacks', async () => {
    const team = testTeam(rows)
    optimizeFor(team, 'HuTao', teamRotationTargets.team)
    await openTeam(team, 'HuTao/optimize')
    expect(text()).not.toContain('Team optimize gives better results')
    expect(opens(team.teamId)).toHaveLength(1)
  })
})
