// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { withBeta } from './betaTeams.mts'
import { numbersFile, teamId, unpackNumbers } from './numbersFile.mts'
import { hasNumbersFor, rolesIn } from './roles.mts'
import { SETTINGS, type Setting, USUAL } from './settings'
import { readJson } from './shell.mts'
import type { Team } from './teams.mts'

/** A team by who does how much of its damage (%); it is built around the first one */
const team = (dps: number, shares: Record<string, number>) =>
  ({
    dps,
    mainDps: Object.keys(shares)[0],
    members: Object.entries(shares).map(([character, sharePercent]) => ({
      character,
      sharePercent,
      constellation: 0,
    })),
  }) as Team
const rolesOf = (name: string, ...teams: Team[]) =>
  rolesIn(name, teams).map(({ id, kind, teams }) => [
    id,
    kind,
    ...teams.map(({ team }) => team.dps),
  ])

describe('the roles of a character', () => {
  it('are both, each with its own teams', () => {
    expect(
      rolesOf(
        'Yelan',
        team(100, { 'Hu Tao': 70, Yelan: 30 }),
        team(90, { Yelan: 60, Furina: 40 })
      )
    ).toEqual([
      ['dps', 'DPS', 90],
      ['support', 'sub-DPS', 100],
    ])
  })

  it('start with the one they are known for', () => {
    expect(
      rolesOf(
        'Bennett',
        team(100, { Mavuika: 95, Bennett: 5 }),
        team(50, { Bennett: 80, Fischl: 20 })
      )
    ).toEqual([
      ['support', 'support', 100],
      ['dps', 'DPS', 50],
    ])
  })

  it('are DPS too where they do most in a team of someone else', () => {
    expect(
      rolesOf('Furina', team(100, { Neuvillette: 40, Furina: 55, Xilonen: 5 }))
    ).toEqual([['dps', 'DPS', 100]])
  })

  it('are one for who only has teams of their own', () => {
    expect(
      rolesOf(
        'Nilou',
        team(100, { Nilou: 30, Nahida: 70 }),
        team(90, { Nilou: 10, Nahida: 90 })
      )
    ).toEqual([['dps', 'DPS', 100, 90]])
    expect(rolesOf('Sucrose', team(80, { Sucrose: 10, Fischl: 90 }))).toEqual([
      ['support', 'driver', 80],
    ])
  })

  it('are none without a team', () => {
    expect(rolesOf('Dori', team(80, { Cyno: 100 }))).toEqual([])
  })
})

const numbersOf = (setting: Setting, isBeta = false) =>
  unpackNumbers(readJson(numbersFile(setting, isBeta)))
/** As the released site and the beta's show them */
const shown = SETTINGS.flatMap((setting) => {
  const released = numbersOf(setting)
  return [
    { setting, site: 'released', ...released },
    { setting, site: 'beta', ...withBeta(released, numbersOf(setting, true)) },
  ]
})
const idsOf = (teams: readonly Team[]) =>
  teams.map(({ members }) => teamId(members.map((m) => m.character))).sort()

describe.each(shown)('the computed teams in $setting ($site)', ({
  site,
  teams,
  upgrades,
}) => {
  it('have the constellations of everyone in each of their roles', () => {
    const names = new Set(
      teams.flatMap(({ members }) => members.map((m) => m.character))
    )
    const missing = [...names].flatMap((name) =>
      rolesIn(name, teams)
        .filter(
          ({ id, teams: [best] }) => !hasNumbersFor(best!, upgrades[name]?.[id])
        )
        .map(({ id }) => `${name} ${id}`)
    )
    expect(missing).toEqual([])
  })

  it('are the same teams as in the other fights', () => {
    const usual = shown.find(
      (one) => one.setting === USUAL && one.site === site
    )!
    expect(idsOf(teams)).toEqual(idsOf(usual.teams))
  })
})
