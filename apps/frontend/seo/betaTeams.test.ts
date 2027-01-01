import { describe, expect, it } from 'vitest'
import { onlyBeta, withBeta } from './betaTeams.mts'
import type { Team, Teams } from './teams.mts'

const team = (dps: number, ...members: string[]) =>
  ({
    dps,
    mainDps: members[0],
    members: members.map((character) => ({ character })),
  }) as Team
const upgrade = (...free: number[]) => ({ members: [], free })
const teams = (values: Partial<Teams>): Teams => ({
  generated: '2026-12-31',
  version: '2.14.0',
  game: '7.3',
  teams: [],
  upgrades: {},
  asMainDps: {},
  ...values,
})
const released = teams({
  teams: [team(300, 'Mavuika', 'Citlali'), team(70, 'Hu Tao', 'Yelan')],
  upgrades: { 'Hu Tao': upgrade(70), Yelan: upgrade(70), Citlali: upgrade(3) },
  asMainDps: { Yelan: upgrade(40), Citlali: upgrade(20) },
})
/** What was computed on top of it */
const onBeta = {
  ...released,
  game: '7.4 beta 3',
  teams: [
    team(300, 'Mavuika', 'Citlali'),
    team(190, 'Hu Tao', 'Pingmo'),
    team(150, 'Hu Tao', 'Yelan'),
  ],
  upgrades: {
    ...released.upgrades,
    'Hu Tao': upgrade(190),
    Pingmo: upgrade(190),
    Yelan: upgrade(150),
  },
  asMainDps: { Citlali: upgrade(20) },
}

describe('the numbers of a beta', () => {
  it('are kept as what is not the same as in the released game', () => {
    expect(onlyBeta(onBeta, released)).toEqual({
      ...onBeta,
      teams: [team(190, 'Hu Tao', 'Pingmo'), team(150, 'Hu Tao', 'Yelan')],
      upgrades: {
        'Hu Tao': upgrade(190),
        Pingmo: upgrade(190),
        Yelan: upgrade(150),
      },
      asMainDps: {},
    })
  })

  it('replace the released ones, and take their places by DPS', () => {
    const shown = withBeta(released, onlyBeta(onBeta, released))
    expect(shown.game).toBe('7.4 beta 3')
    expect(shown.teams.map(({ dps, isBeta }) => [dps, isBeta])).toEqual([
      [300, undefined],
      [190, true],
      [150, true],
    ])
    expect(shown.upgrades).toEqual(onBeta.upgrades)
    // (Yelan is judged in a team built around her no more)
    expect(shown.asMainDps).toEqual(onBeta.asMainDps)
  })

  it('stay the same when they are computed again on top of themselves', () => {
    const beta = onlyBeta(onBeta, released)
    expect(onlyBeta(withBeta(released, beta), released)).toEqual(beta)
  })
})
