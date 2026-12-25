/**
 * The rotation window's figures with a KQM result's builds: a weapon or set effect the play has off
 * at a hit is off in its damage too, though those builds count it by rule.
 */
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTimelineFigures } from './TimelineFigures'

vi.mock('@genshin-optimizer/engine/optimizers/team', () => ({
  previewEvaluation: vi.fn(),
}))
const database = {
  teams: { get: () => ({ loadoutData: [], teamOpt: {} }) },
  teamChars: { get: () => undefined },
}
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => database,
  useDBMeta: () => ({ gender: 'F' }),
}))
const teamOpt = [{}]
vi.mock('./useTeamOpt', () => ({ useTeamOpt: () => teamOpt }))
vi.mock('./buffs', () => ({ buffEffects: vi.fn(), describeTimed: vi.fn() }))

const evaluate = vi.mocked(previewEvaluation)
const NOBLESSE = { owner: 'Bennett', path: ['NoblesseOblige', 'set4'] } as const
const hit = (t: number): SimHit => ({
  t,
  characterKey: 'HuTao',
  path: ['charged', 'dmg'],
  tag: 'charged',
  element: 'pyro',
  label: 'Charged Attack',
})
/** Two hits: Noblesse Oblige's buff comes after the first */
const play = (): SimulationResult => ({
  hits: [hit(10), hit(200)],
  frames: 900,
  start: 0,
  buffWindows: [
    {
      owner: NOBLESSE.owner,
      path: [...NOBLESSE.path],
      value: 'on',
      start: 100,
      end: 800,
    },
  ],
  countedBuffs: [],
  actions: [],
  notes: [],
  warnings: [],
  unsupported: [],
})
const none = () => undefined
const figures = (sim: SimulationResult, overrides?: TeamDataOverrides) =>
  renderHook(() => useTimelineFigures('team', sim, none, true, overrides))
const sent = async () => {
  await waitFor(() => expect(evaluate).toHaveBeenCalled())
  return evaluate.mock.calls[0][3].attacks.HuTao!
}
const isNoblesse = ({ path }: { path: readonly string[] }) =>
  path[0] === 'NoblesseOblige'

afterEach(() => {
  cleanup()
  evaluate.mockReset()
})

describe("the rotation window's figures", () => {
  it("turn off what a KQM result's builds count by rule, at the hits before it is on", async () => {
    evaluate.mockResolvedValue(undefined)
    figures(play(), {
      ownKit: false,
      ownBuild: false,
      extraConditionals: { Bennett: { NoblesseOblige: { set4: 'on' } } },
    })
    const attacks = await sent()
    expect(attacks).toHaveLength(2)
    const off = attacks.filter((a) =>
      a.limits?.some((l) => isNoblesse(l) && l.hits === 0)
    )
    expect(off).toHaveLength(1)
  })

  it('turn on what those builds do not count, at the hits it is on for', async () => {
    evaluate.mockResolvedValue(undefined)
    figures(play(), { ownKit: false, ownBuild: false })
    const attacks = await sent()
    expect(
      attacks.filter((a) =>
        a.states?.some((s) => isNoblesse(s) && s.value === 'on')
      )
    ).toHaveLength(1)
    expect(attacks.some((a) => a.limits?.some(isNoblesse))).toBe(false)
  })

  it("keep every gear effect's own state with the members' builds", async () => {
    evaluate.mockResolvedValue(undefined)
    figures(play())
    const attacks = await sent()
    expect(
      attacks.filter((a) =>
        a.states?.some((s) => isNoblesse(s) && s.value === 'on')
      )
    ).toHaveLength(1)
  })
})
