/**
 * The hits of a result's timeline the run does not count (its first rotations, under other buffs):
 * their own damage, worked out in the background.
 */
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAttackFigures } from './TimelineFigures'

vi.mock('@genshin-optimizer/engine/optimizers/team', () => ({
  previewEvaluation: vi.fn(),
}))
const database = {}
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => database,
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('./useTeamOpt', () => ({ useTeamOpt: () => [{}] }))
vi.mock('./buffs', () => ({ buffEffects: vi.fn(), describeTimed: vi.fn() }))

const evaluate = vi.mocked(previewEvaluation)
const attack = (hits: number): TeamOptAttack => ({
  path: ['charged', 'dmg'],
  hits,
  hitMode: 'avgHit',
})
const builds: TeamDataOverrides = {}
/** Each attack's damage: 100 a hit, times its place in the list */
const answer = () =>
  evaluate.mockImplementation(
    async (_db, _team, _gender, { attacks }) =>
      ({
        attacks: Object.fromEntries(
          Object.entries(attacks).map(([ck, list]) => [
            ck,
            list!.map(({ hits }, i) => 100 * (i + 1) * hits),
          ])
        ),
      }) as never
  )
const render = (
  attacks: Parameters<typeof useAttackFigures>[1],
  overrides: TeamDataOverrides | undefined = builds
) =>
  renderHook(
    (props: {
      attacks: Parameters<typeof useAttackFigures>[1]
      overrides: TeamDataOverrides | undefined
    }) => useAttackFigures('team', props.attacks, props.overrides, 'HuTao'),
    { initialProps: { attacks, overrides } }
  )

afterEach(() => {
  cleanup()
  evaluate.mockReset()
})

describe('useAttackFigures', () => {
  it('gives each attack its damage per hit, evaluated with its own hits (a buff can cover some)', async () => {
    answer()
    const attacks = {
      HuTao: new Map([
        ['a', attack(0.5)],
        ['b', attack(3)],
      ]),
    }
    const { result } = render(attacks)
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(result.current).toBeDefined())
    expect([...result.current!.HuTao!]).toEqual([
      ['a', 100],
      ['b', 200],
    ])
    expect(evaluate.mock.calls[0][3].attacks.HuTao).toEqual([
      attack(0.5),
      attack(3),
    ])
    expect(evaluate.mock.calls[0][5]).toBe(builds)
  })

  it('works out only the attacks it does not know yet', async () => {
    answer()
    const { result, rerender } = render({ HuTao: new Map([['a', attack(1)]]) })
    await waitFor(() => expect(result.current).toBeDefined())
    rerender({
      attacks: {
        HuTao: new Map([
          ['a', attack(1)],
          ['b', attack(2)],
        ]),
        Yelan: new Map([['a', attack(1)]]),
      },
      overrides: builds,
    })
    await waitFor(() => expect(result.current?.Yelan).toBeDefined())
    expect(evaluate).toHaveBeenCalledTimes(2)
    expect(evaluate.mock.calls[1][3].attacks).toEqual({
      HuTao: [attack(2)],
      Yelan: [attack(1)],
    })
    expect([...result.current!.HuTao!.keys()]).toEqual(['a', 'b'])
    // (one play again, Energy hidden: known at once)
    rerender({
      attacks: { HuTao: new Map([['a', attack(1)]]) },
      overrides: builds,
    })
    expect(result.current!.HuTao!.get('a')).toBe(100)
    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('starts over with other builds', async () => {
    answer()
    const attacks = { HuTao: new Map([['a', attack(1)]]) }
    const { result, rerender } = render(attacks)
    await waitFor(() => expect(result.current).toBeDefined())
    rerender({ attacks, overrides: { bonusStats: {} } })
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(result.current).toBeDefined())
    expect(evaluate).toHaveBeenCalledTimes(2)
  })

  it('asks once for an attack that has no damage, and stops', async () => {
    evaluate.mockResolvedValue({ attacks: {} } as never)
    const { result } = render({ HuTao: new Map([['a', attack(1)]]) })
    await waitFor(() => expect(result.current).toBeDefined())
    await new Promise((r) => setTimeout(r, 30))
    expect(result.current!.HuTao!.get('a')).toBeUndefined()
    expect(evaluate).toHaveBeenCalledTimes(1)
  })

  it('has none when it cannot be worked out, and asks for nothing without builds or attacks', async () => {
    evaluate.mockRejectedValue(new Error('worker'))
    const { result } = render({ HuTao: new Map([['a', attack(1)]]) })
    await new Promise((r) => setTimeout(r, 30))
    expect(result.current).toBeUndefined()
    expect(evaluate).toHaveBeenCalledTimes(1)
    render(undefined)
    render({ HuTao: new Map() })
    renderHook(() =>
      useAttackFigures(
        'team',
        { HuTao: new Map([['a', attack(1)]]) },
        undefined,
        undefined
      )
    )
    await new Promise((r) => setTimeout(r, 30))
    expect(evaluate).toHaveBeenCalledTimes(1)
  })
})
