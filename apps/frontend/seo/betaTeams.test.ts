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
  ...values,
})
const released = teams({
  teams: [team(300, 'Mavuika', 'Citlali'), team(70, 'Hu Tao', 'Yelan')],
  upgrades: {
    'Hu Tao': { dps: upgrade(70) },
    Yelan: { dps: upgrade(40), support: upgrade(70) },
    Citlali: { dps: upgrade(20), support: upgrade(3) },
  },
})
/** What was computed on top of it */
const onBeta: Teams = {
  ...released,
  game: '7.4 beta 3',
  teams: [
    team(300, 'Mavuika', 'Citlali'),
    team(190, 'Hu Tao', 'Pingmo'),
    team(150, 'Hu Tao', 'Yelan'),
  ],
  upgrades: {
    ...released.upgrades,
    'Hu Tao': { dps: upgrade(190) },
    Pingmo: { support: upgrade(190) },
    // (she is the DPS of no team anymore)
    Yelan: { support: upgrade(150) },
  },
}

describe('the numbers of a beta', () => {
  it('are kept as what is not the same as in the released game', () => {
    expect(onlyBeta(onBeta, released)).toEqual({
      ...onBeta,
      teams: [team(190, 'Hu Tao', 'Pingmo'), team(150, 'Hu Tao', 'Yelan')],
      upgrades: {
        'Hu Tao': { dps: upgrade(190) },
        Pingmo: { support: upgrade(190) },
        Yelan: { support: upgrade(150) },
      },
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
  })

  it('stay the same when they are computed again on top of themselves', () => {
    const beta = onlyBeta(onBeta, released)
    expect(onlyBeta(withBeta(released, beta), released)).toEqual(beta)
  })
})
