import { isAppBusy } from '@genshin-optimizer/gi/ui'
import { inTurn } from './useBestTeams'

it('holds the databases while a search runs, also one that fails', async () => {
  const during: boolean[] = []
  const run = async () => {
    await Promise.resolve()
    during.push(isAppBusy())
  }
  const first = inTurn(run)
  const second = inTurn(async () => {
    await run()
    throw new Error('no')
  })
  await first
  await expect(second).rejects.toThrow('no')
  expect(during).toEqual([true, true])
  expect(isAppBusy()).toBe(false)
})
