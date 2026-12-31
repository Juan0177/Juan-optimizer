import type {
  KqmOption,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EveryWeaponButton,
  EveryWeaponProgress,
  useEveryWeapon,
  withTaken,
} from './everyWeapon'

const mocks = vi.hoisted(() => ({
  pick: vi.fn(),
  database: {},
  i18n: {},
}))
vi.mock('@genshin-optimizer/engine/optimizers/kqm', () => ({
  kqmWithEveryWeapon: (kqm: object, characterKey: string) => ({
    ...kqm,
    every: characterKey,
  }),
  pickTeamKqm: mocks.pick,
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: mocks.i18n,
    t: (_: string, text: string) => text,
  }),
}))
vi.mock('@genshin-optimizer/gi/db-ui', () => ({
  useDatabase: () => mocks.database,
  useDBMeta: () => ({ gender: 'F' }),
}))
vi.mock('@genshin-optimizer/gi/rotation-search', () => ({
  loggedFailure: (reason: Error) => ({ message: reason.message }),
}))
vi.mock('./compareBase', () => ({
  optionId: (_: string, o: KqmOption) =>
    `${o.weapon.key}${o.weapon.refinement}`,
}))
vi.mock('./failureText', () => ({
  useFailureText: () => (failure: { message: string }) => failure.message,
}))
vi.mock('./useKqmRun', () => ({ kqmWrittenRotation: () => undefined }))

const option = (key: string, total: number, extra: object = {}) =>
  ({
    weapon: { key, refinement: 5 },
    total,
    unmet: false,
    ...extra,
  }) as unknown as KqmOption
const makeResult = () => {
  const own = { weapon: { key: 'A', refinement: 5 }, sets: { S: 4 } }
  return {
    builds: { Furina: own, Nahida: own },
    rankings: {
      Furina: { weapons: [option('A', 10)] },
      Nahida: { weapons: [option('A', 10)] },
    },
  } as unknown as KqmResult
}
const runSettings = { kqm: { talents: 10 } } as unknown as TeamOpt

function Page({
  result,
  member = 'Furina',
}: {
  result: KqmResult
  member?: 'Furina' | 'Nahida'
}) {
  const [isOn, setIsOn] = useState(false)
  const every = useEveryWeapon({
    teamId: 'team',
    result,
    runSettings,
    characterKey: member,
    isOn,
  })
  return (
    <div>
      <EveryWeaponButton
        isOn={isOn}
        isRunning={every.isRunning}
        onChange={setIsOn}
      />
      {isOn && !every.weapons && (
        <EveryWeaponProgress count={every.count} failure={every.failure} />
      )}
      <output>{every.weapons?.map((o) => o.weapon.key).join(' ')}</output>
    </div>
  )
}
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
const shown = () => screen.getByRole('status').textContent

/** The runs asked for, each to be answered by the test */
type Asked = {
  args: Parameters<
    typeof import('@genshin-optimizer/engine/optimizers/kqm').pickTeamKqm
  >[0]
  answer: (weapons: KqmOption[]) => Promise<void>
  fail: (message: string) => Promise<void>
}
let asked: Asked[]

describe('every weapon compared', () => {
  beforeEach(() => {
    asked = []
    mocks.pick.mockReset().mockImplementation((args: Asked['args']) => {
      const { promise, resolve, reject } = Promise.withResolvers<unknown>()
      asked.push({
        args,
        answer: (weapons) =>
          act(async () =>
            resolve({ rankings: { [args.characterKey]: { weapons } } })
          ),
        fail: (message) => act(async () => reject(new Error(message))),
      })
      return promise
    })
  })

  it('ranks them on the run’s team when asked, and says how far it is', async () => {
    const result = makeResult()
    render(<Page result={result} />)
    expect(asked).toHaveLength(0)
    press('Compare all weapons')
    expect(asked).toHaveLength(1)
    const [{ args, answer }] = asked
    expect(args).toMatchObject({
      teamOpt: { kqm: { talents: 10, every: 'Furina' } },
      characterKey: 'Furina',
      weapon: { key: 'A', refinement: 5 },
      sets: { S: 4 },
    })
    expect(args.result).toBe(result)
    act(() =>
      args.onStep?.({ stage: 'rank', count: { done: 61, total: 60 } } as never)
    )
    expect(screen.getByText('60 / 60')).toBeTruthy()
    await answer([option('B', 30), option('A', 10)])
    expect(shown()).toBe('B A')
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('keeps them for the result, by member', async () => {
    const result = makeResult()
    const { rerender } = render(<Page result={result} />)
    press('Compare all weapons')
    await asked[0].answer([option('B', 30)])
    rerender(<Page result={result} member="Nahida" />)
    expect(shown()).toBe('')
    await asked[1].answer([option('C', 30)])
    expect(shown()).toBe('C')
    rerender(<Page result={result} />)
    expect(shown()).toBe('B')
    press('Only the run’s weapons')
    expect(shown()).toBe('')
    press('Compare all weapons')
    expect(shown()).toBe('B')
    expect(asked).toHaveLength(2)
    rerender(<Page result={makeResult()} />)
    expect(asked).toHaveLength(3)
  })

  it('stops when cancelled, and starts again when asked again', async () => {
    render(<Page result={makeResult()} />)
    press('Compare all weapons')
    expect(asked[0].args.isCancelled?.()).toBe(false)
    press('Cancel')
    expect(asked[0].args.isCancelled?.()).toBe(true)
    await asked[0].answer([option('B', 30)])
    expect(shown()).toBe('')
    press('Compare all weapons')
    expect(asked).toHaveLength(2)
    await asked[1].answer([option('C', 30)])
    expect(shown()).toBe('C')
  })

  it('stops for a member no longer shown', () => {
    const result = makeResult()
    const { rerender, unmount } = render(<Page result={result} />)
    press('Compare all weapons')
    rerender(<Page result={result} member="Nahida" />)
    expect(asked[0].args.isCancelled?.()).toBe(true)
    expect(asked[1].args.isCancelled?.()).toBe(false)
    unmount()
    expect(asked[1].args.isCancelled?.()).toBe(true)
  })

  it('says why it failed, and tries again when asked again', async () => {
    render(<Page result={makeResult()} />)
    press('Compare all weapons')
    await asked[0].fail('Out of memory')
    expect(screen.getByRole('alert').textContent).toBe('Out of memory')
    press('Only the run’s weapons')
    press('Compare all weapons')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(asked).toHaveLength(2)
  })
})

describe('withTaken', () => {
  it('adds the one-copy weapons a teammate holds, in their place', () => {
    const taken = option('T', 20, { takenFrom: 'Nahida' })
    const result = {
      rankings: {
        Furina: { weapons: [option('X', 25), taken, option('A', 10)] },
      },
    } as unknown as KqmResult
    const keys = (weapons: KqmOption[]) =>
      withTaken(weapons, result, 'Furina').map((o) => o.weapon.key)
    expect(
      keys([option('B', 30), option('A', 10), option('U', 99, { unmet: true })])
    ).toEqual(['B', 'T', 'A', 'U'])
    expect(keys([option('T', 20)])).toEqual(['T'])
  })
})
